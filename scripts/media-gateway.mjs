import { IMPORTED_IMAGE_MAX_BYTES } from '../services/imageLimits.mjs';
import { vibeBaseModel, vibeModelKey } from '../services/vibeProtocol.mjs';
import {
  filterEffectiveCharacterReferences,
  resolvePreciseReferenceCaption,
  selectPreciseReferenceBucket,
} from '../services/preciseReferenceProtocol.mjs';
export { selectPreciseReferenceBucket };
import { GenerationTasks, DEFAULT_GENERATION_INTERVAL_SECONDS, MAX_GENERATION_INTERVAL_SECONDS, validateGenerationInterval, validateGenerationIntervalJitter } from '../worker/generationTasks.mjs';
import { createAgentRollJobs } from './agent-roll-jobs.mjs';
import { createDesktopGenerationJobs, handleGenerationJobRequest } from './generation-gateway.mjs';
import { readGenerationResponse } from './generation-output.mjs';
import { parseHttpError } from '../services/httpErrors.mjs';
import { normalizeLanguage, translate } from '../locales/index.mjs';
import { execFile as nodeExecFile } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { Agent as HttpAgent, createServer, request as httpRequest } from 'node:http';
import { connect as connectSocket, isIP } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, isAbsolute, join, normalize, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { createGzip, gzip as nodeGzip } from 'node:zlib';
import { Agent, ProxyAgent, fetch as undiciFetch, getGlobalDispatcher } from 'undici';
const initialGlobalDispatcher = getGlobalDispatcher();
import { handleTagTranslationRequest } from './free-tag-translator.mjs';
import { StChatu8Bridge, installSillyTavernBridgeExtension } from './st-chatu8-bridge.mjs';
import { StBaiBaiBridge } from './st-baibai-bridge.mjs';
import { ImageTaggerService } from './image-tagger.mjs';
import { LamaInpaintService } from './lama-inpaint.mjs';
import { MEDIA_REMOTE_HOSTS, CODEX_MEDIA_HOSTS, LAN_ACCESS_COOKIE } from '../worker/sharedWhitelist.mjs';
import { fetchCodexData } from '../worker/codexRemote.mjs';
import { LOCAL_RELEASE_ATOM_PATH, RELEASE_ATOM } from '../services/appReleases.mjs';
import { DEFAULT_NAI_BILLING, estimateNaiBilling, isNaiBillingRules } from '../worker/naiBilling.mjs';
import { normalizeCloudQueueCount } from '../worker/cloudQueueNumbers.mjs';
import { getCloudQueueGenerationUrl } from '../worker/cloudQueueTarget.mjs';
import { PIXIV_IMAGE_HOST, PIXIV_REFERER, PixivGalleryService } from './pixiv-local.mjs';
import { PixivWebLoginOrchestrator } from './pixiv-web-login.mjs';
import { localBackupService, saveBackupConfig, openInExplorer } from './local-backup.mjs';
import { getDesktopLauncherStatus, createDesktopLauncher, openDesktopFolder, generateLauncherBatContent } from './desktop-launcher.mjs';
import { StyleCollector, collectorLocalRequest } from './style-collector.mjs';
import { createResponseMemoryCache, danbooruResponseTtl } from './media-memory-cache.mjs';
import { createDanbooruLimiter, createDanbooruDiskCache } from './danbooru-loading.mjs';
import { createDanbooruResponseFailure, createDanbooruNetworkFailure } from '../services/danbooruErrors.mjs';
import { getLanUrls } from './local-server-runtime.mjs';
import { storageLocationStatus, getStoragePreferences, updateStoragePreferences, getDefaultExportDirectory, pickStorageDirectory, validateStorageSwitch } from './storage-locations.mjs';
import { createArtistSamples, validateArtistSampleSource, pickArtistSampleFile } from './artist-samples.mjs';
import { createComicFontManager, COMIC_FONT_UPLOAD_LIMIT } from './comic-fonts.mjs';
import { handleExportLocationRequest } from './export-locations.mjs';
import {
  THUMB_WIDTHS,
  THUMBNAIL_JOB_CONCURRENCY,
  ThumbnailCache,
  selectThumbnailConcurrency,
  createThumbnailPreWarmer,
} from './gateway-thumbnail-cache.mjs';
import { createPixivGalleryHandler } from './gateway-pixiv-routes.mjs';

export { selectThumbnailConcurrency, createThumbnailPreWarmer };

const VIBE_RECOVERY_DIR = join(process.cwd(), 'local-data', 'vibe-recovery');
const CLOUD_QUEUE_CONFIG_FILE = join(process.cwd(), 'local-data', 'cloud-queue.json');
const CLOUD_QUEUE_CONFIG_VERSION = 2;
const LAN_CONFIG_FILE = join(process.cwd(), 'local-data', 'lan-access.json');
const MAX_REMOTE_ORIGINS = 32;
const SOURCE_LIMIT = 2048;
const INPUT_LIMIT = 30 * 1024 * 1024;
const GENERATION_REQUEST_LIMIT = 20 * 1024 * 1024;
const VIBE_ENCODING_CACHE_LIMIT = 128 * 1024 * 1024;
const PRECISE_REFERENCE_CACHE_LIMIT = 128 * 1024 * 1024;
const NAI_GENERATE_URL = 'https://image.novelai.net/ai/generate-image';
const NAI_GENERATE_STREAM_URL = 'https://image.novelai.net/ai/generate-image-stream';
const NAI_ENCODE_VIBE_URL = 'https://image.novelai.net/ai/encode-vibe';
// 官方独立放大器：线性 2×（像素面积 4×），不走扩散重绘，只接受 V5 系列模型，倍率由接口固定。
const NAI_UPSCALE_URL = 'https://image.novelai.net/ai/upscale';
// 官方导演工具（Director Tools）：去背景 / 提线稿 / 草图 / 上色 / 换情绪 / 去杂。
const NAI_AUGMENT_URL = 'https://image.novelai.net/ai/augment-image';
const NAI_AUGMENT_REQ_TYPES = new Set(['bg-removal', 'lineart', 'sketch', 'declutter', 'colorize', 'emotion']);
const MAX_AUGMENT_REQUEST_BYTES = 32 * 1024 * 1024;
const MAX_AUGMENT_RESULT_BYTES = 64 * 1024 * 1024;
const NAI_UPSCALE_MODEL = 'nai-diffusion-5-full';
// 拼车等成员网关按官方网页默认校验 nai-diffusion-5-curated，拒收 5-full。
const NAI_GATEWAY_UPSCALE_MODEL = 'nai-diffusion-5-curated';
// 原图 24 MB 足以覆盖 4K 以上成品；4× 结果按 4096² PNG 上限预留余量。
const MAX_UPSCALE_SOURCE_BYTES = 24 * 1024 * 1024;
const MAX_UPSCALE_RESULT_BYTES = 128 * 1024 * 1024;
// 账户接口的官方地址：`image` 域名是官方 400 报错里点名的地址（「update to the image URL」），
// `text` 是官方文本域、实测账户接口同样可用。`api` 域名已弃用——裸请求与带 Origin/Referer/UA
// 的请求一律回 400，所以不再尝试。两个域名串行回退，避免单个域名抖动拖垮额度同步。
export const NAI_SUBSCRIPTION_URLS = [
  'https://image.novelai.net/user/subscription',
  'https://text.novelai.net/user/subscription',
];
const NAI_SUBSCRIPTION_URL = NAI_SUBSCRIPTION_URLS[0];
const CLOUD_QUEUE_URL = '';
const CLOUD_QUEUE_POLL_INTERVAL = 1000;
const CLOUD_QUEUE_WAIT_TIMEOUT = 300_000;
export const DEFAULT_GENERATION_TIMEOUT_SECONDS = 300;
export const MIN_GENERATION_TIMEOUT_SECONDS = 60;
export const MAX_GENERATION_TIMEOUT_SECONDS = 3600;
export const normalizeGenerationTimeoutSeconds = value => {
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric >= MIN_GENERATION_TIMEOUT_SECONDS && numeric <= MAX_GENERATION_TIMEOUT_SECONDS
    ? numeric
    : DEFAULT_GENERATION_TIMEOUT_SECONDS;
};
export const validateGenerationTimeoutSeconds = value => {
  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric < MIN_GENERATION_TIMEOUT_SECONDS || numeric > MAX_GENERATION_TIMEOUT_SECONDS) {
    throw Object.assign(new Error('生图等待超时须为 1～60 分钟（60～3600 秒）'), { status: 400, code: 'invalid_generation_timeout' });
  }
  return numeric;
};
const CLOUD_QUEUE_STATUS_TTL = 5 * 60 * 1000;
// 公共队列记录按 Key 指纹 + taskId 组合隔离：同一 taskId 在不同 Key 下互不覆盖，
// 状态查询与取消也不会串到别的 Key 的在途 controller。
const CLOUD_QUEUE_TERMINAL_PHASES = new Set(['completed', 'cancelled', 'error']);
const CLOUD_QUEUE_TERMINAL_LIMIT = 256;
const cloudQueueTaskKey = (keyHash, taskId) => `${keyHash}\u0000${taskId}`;
// 与 worker 共享的基础白名单（单一来源 worker/sharedWhitelist.mjs）；
// 网关额外允许 i.pximg.net，见 getValidatedSource 内注释。
const ALLOWED_REMOTE_HOSTS = new Set(MEDIA_REMOTE_HOSTS);
const ALLOWED_AITAG_API_PATHS = [
  /^\/api\/config$/,
  /^\/api\/ai_works_search$/,
  /^\/api\/rank\/monthly\/(?:real|fixed)$/,
  /^\/api\/work\/\d+$/,
];
const execFile = promisify(nodeExecFile);
export const AITAG_IMAGE_HOST = 'ai-img.10118899.xyz';
export const AITAG_REFERER = 'https://aitag.win/';
export const AITAG_BROWSER_HEADERS = {
  accept: 'application/json, text/plain, */*',
  referer: AITAG_REFERER,
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
};

const vibeEncodingJobs = new Map();
const pendingVibeRecoveries = new Map();
export const assertVibeEncodingIdle = vibeId => {
  if (vibeEncodingJobs.size || [...pendingVibeRecoveries.values()].some(recovery => !recovery.vibeId || recovery.vibeId === vibeId)) {
    throw Object.assign(new Error('Vibe 编码或已付费编码恢复尚未完成，暂时不能永久删除'), { status: 409, code: 'vibe_delete_busy' });
  }
  // 删除前让旧草稿重新核实持久编码，不能凭缓存生成并保存悬空引用。
  for (const [key, entry] of vibeEncodingMemoryCache.entries) if (key.startsWith(`${vibeId}:`)) {
    vibeEncodingMemoryCache.entries.delete(key); vibeEncodingMemoryCache.total -= entry.size;
  }
};
const vibeCacheHmacSecret = randomBytes(32);
const confirmedNovelAiVibeCacheKeys = new Set();
const preciseReferenceImageCache = new Map();
let preciseReferenceImageCacheSize = 0;
const preciseReferenceImageJobs = new Map();

export const normalizeCloudQueueServiceUrl = (value, options = {}) => {
  const raw = String(value || '').trim();
  if (!raw) {
    if (options.allowEmpty) return '';
    throw new Error('公共队列服务地址不能为空');
  }
  let url;
  try { url = new URL(raw); } catch { throw new Error('公共队列服务地址必须是完整的 HTTP(S) 地址'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !url.hostname) {
    throw new Error('公共队列服务地址必须是无凭据、无查询参数的 HTTP(S) 地址');
  }
  return url.href.replace(/\/+$/, '');
};

export const normalizeCloudQueuePreferences = value => {
  const serviceUrl = (() => {
    try { return normalizeCloudQueueServiceUrl(value?.serviceUrl || '', { allowEmpty: true }); } catch { return ''; }
  })();
  return {
    enabled: value?.enabled === true && Boolean(serviceUrl),
    greeting: String(value?.greeting || '正在生成中～').trim().slice(0, 15),
    showGreeting: value?.showGreeting !== false,
    serviceUrl,
    generationIntervalSeconds: Number.isFinite(value?.generationIntervalSeconds) && value.generationIntervalSeconds >= 0 && value.generationIntervalSeconds <= MAX_GENERATION_INTERVAL_SECONDS && Math.round(value.generationIntervalSeconds * 10) / 10 === value.generationIntervalSeconds ? value.generationIntervalSeconds : DEFAULT_GENERATION_INTERVAL_SECONDS,
    // 0 = 关闭随机浮动，按固定间隔等待；>0 时每次在该百分比内随机前后浮动。
    generationIntervalJitterPercent: Number.isFinite(value?.generationIntervalJitterPercent) && value.generationIntervalJitterPercent >= 0 && value.generationIntervalJitterPercent <= 100 && Math.round(value.generationIntervalJitterPercent) === value.generationIntervalJitterPercent ? value.generationIntervalJitterPercent : 0,
  };
};

const isCloudQueuePreferenceObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value)
  && ('enabled' in value || 'greeting' in value || 'showGreeting' in value || 'serviceUrl' in value));

const normalizeCloudQueueStore = value => {
  const accounts = {};
  const rawAccounts = value?.version === CLOUD_QUEUE_CONFIG_VERSION && value.accounts && typeof value.accounts === 'object'
    ? value.accounts
    : {};
  for (const [keyHash, preferences] of Object.entries(rawAccounts)) {
    if (/^[0-9a-f]{16,128}$/.test(keyHash)) accounts[keyHash] = normalizeCloudQueuePreferences(preferences);
  }
  const legacy = value?.version === CLOUD_QUEUE_CONFIG_VERSION
    ? (isCloudQueuePreferenceObject(value.legacy) ? normalizeCloudQueuePreferences(value.legacy) : null)
    : (isCloudQueuePreferenceObject(value) ? normalizeCloudQueuePreferences(value) : null);
  return {
    version: CLOUD_QUEUE_CONFIG_VERSION,
    accounts,
    legacy,
    generationTimeoutSeconds: normalizeGenerationTimeoutSeconds(value?.generationTimeoutSeconds),
  };
};

const loadCloudQueuePreferences = async () => {
  try {
    return normalizeCloudQueueStore(JSON.parse(await readFile(CLOUD_QUEUE_CONFIG_FILE, 'utf8')));
  } catch {
    return normalizeCloudQueueStore(null);
  }
};

const keyHashFromAuthorization = authorization => {
  const value = String(authorization || '');
  if (!value.startsWith('Bearer ')) return '';
  const apiKey = value.slice(7).trim();
  return apiKey ? createHash('sha256').update(apiKey).digest('hex') : '';
};

const keyHashFromRequest = req => keyHashFromAuthorization(req?.headers?.authorization);

const resolveCloudQueuePreferences = (store, keyHash) => {
  if (keyHash && store.accounts[keyHash]) return { preferences: { ...store.accounts[keyHash] }, migrated: false };
  if (keyHash && store.legacy) {
    // 旧版本只有一份全局设置：首次带 Key 访问时迁移给该 Key，避免把历史设置悄悄丢掉。
    store.accounts[keyHash] = { ...store.legacy };
    store.legacy = null;
    return { preferences: { ...store.accounts[keyHash] }, migrated: true };
  }
  return { preferences: normalizeCloudQueuePreferences(null), migrated: false };
};

let cloudQueueConfigWrite = Promise.resolve();
const saveCloudQueuePreferences = store => {
  const snapshot = {
    version: CLOUD_QUEUE_CONFIG_VERSION,
    accounts: Object.fromEntries(Object.entries(store.accounts || {}).map(([keyHash, preferences]) => [keyHash, normalizeCloudQueuePreferences(preferences)])),
    ...(store.legacy ? { legacy: normalizeCloudQueuePreferences(store.legacy) } : {}),
  };
  cloudQueueConfigWrite = cloudQueueConfigWrite.catch(() => {}).then(async () => {
    await mkdir(join(process.cwd(), 'local-data'), { recursive: true });
    const temporary = `${CLOUD_QUEUE_CONFIG_FILE}.tmp`;
    await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
    await rename(temporary, CLOUD_QUEUE_CONFIG_FILE);
  });
  return cloudQueueConfigWrite;
};

const delay = (milliseconds, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason || new DOMException('Aborted', 'AbortError'));
  const finish = () => {
    signal?.removeEventListener('abort', abort);
    resolve();
  };
  const timer = setTimeout(finish, milliseconds);
  const abort = () => {
    clearTimeout(timer);
    reject(signal.reason || new DOMException('Aborted', 'AbortError'));
  };
  signal?.addEventListener('abort', abort, { once: true });
});

const readQueueJson = async response => {
  const text = await response.text();
  let payload;
  try { payload = JSON.parse(text || '{}'); } catch { payload = null; }
  if (!response.ok) {
    const error = new Error(payload?.detail || text || `队列服务返回 ${response.status}`);
    error.status = 503;
    error.code = 'CLOUD_QUEUE_UNAVAILABLE';
    throw error;
  }
  return payload || {};
};

export class CloudQueueCoordinator {
  constructor(requestRemote, baseUrl = CLOUD_QUEUE_URL, { waitTimeoutMs = CLOUD_QUEUE_WAIT_TIMEOUT, pollIntervalMs = CLOUD_QUEUE_POLL_INTERVAL, statusTtlMs = CLOUD_QUEUE_STATUS_TTL, terminalLimit = CLOUD_QUEUE_TERMINAL_LIMIT, now = Date.now } = {}) {
    this.requestRemote = requestRemote;
    this.baseUrl = baseUrl ? normalizeCloudQueueServiceUrl(baseUrl, { allowEmpty: true }) : '';
    this.clientId = randomUUID();
    this.tasks = new Map();
    this.waitTimeoutMs = waitTimeoutMs;
    this.pollIntervalMs = pollIntervalMs;
    this.statusTtlMs = statusTtlMs;
    this.terminalLimit = terminalLimit;
    this.now = now;
  }

  // 只清理终态：waiting/generating/preparing/joining/ready 等活动记录无论多久都必须保留，
  // 否则在途任务会失去状态与 controller；终态按 TTL 加数量上限有界清理。
  prune(at = this.now()) {
    const terminals = [];
    for (const [key, status] of this.tasks) {
      if (CLOUD_QUEUE_TERMINAL_PHASES.has(status.phase)) terminals.push([key, status]);
    }
    for (const [key, status] of terminals) {
      if (at - status.updatedAt > this.statusTtlMs) this.tasks.delete(key);
    }
    const retained = terminals.filter(([key]) => this.tasks.has(key));
    if (retained.length > this.terminalLimit) {
      retained.sort((left, right) => left[1].updatedAt - right[1].updatedAt);
      for (const [key] of retained.slice(0, retained.length - this.terminalLimit)) this.tasks.delete(key);
    }
  }

  // 每次排队入口都新建一条记录：同 Key 同 taskId 仍在途时明确拒绝，
  // 避免新请求覆盖在途 controller 或把取消串到别的任务上。新记录从零开始，
  // 不能沿用上一次遗留的 cleanupError 等终态信息。
  claim(keyHash, taskId, patch = {}) {
    const key = cloudQueueTaskKey(keyHash, taskId);
    const previous = this.tasks.get(key);
    if (previous && !CLOUD_QUEUE_TERMINAL_PHASES.has(previous.phase)) {
      throw Object.assign(new Error('该排队任务仍在进行中，请勿重复提交'), { status: 409, code: 'QUEUE_TASK_IN_USE' });
    }
    const next = { ...patch, taskId, keyHash, updatedAt: this.now() };
    this.tasks.set(key, next);
    this.prune();
    return next;
  }

  update(keyHash, taskId, patch) {
    const key = cloudQueueTaskKey(keyHash, taskId);
    const previous = this.tasks.get(key) || { taskId, keyHash };
    const next = { ...previous, ...patch, taskId, keyHash, updatedAt: this.now() };
    this.tasks.set(key, next);
    this.prune();
    return next;
  }

  get(keyHash, taskId) {
    return this.tasks.get(cloudQueueTaskKey(keyHash, taskId)) || null;
  }

  async post(path, body, serviceUrl = this.baseUrl, signal) {
    if (!serviceUrl) throw new Error('公共队列服务地址未配置');
    return readQueueJson(await this.requestRemote(`${serviceUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([AbortSignal.timeout(15_000), ...(signal ? [signal] : [])]),
    }));
  }

  async join({ apiKey, keyHash: keyHashHint, taskId, greeting = '', showGreeting = true, serviceUrl = this.baseUrl, signal }) {
    const queueUrl = normalizeCloudQueueServiceUrl(serviceUrl);
    const keyHash = keyHashHint || createHash('sha256').update(apiKey).digest('hex');
    const userId = this.clientId;
    const common = { key_hash: keyHash, user_id: userId, task_id: taskId };
    const timeoutSignal = AbortSignal.timeout(this.waitTimeoutMs);
    const queueSignal = AbortSignal.any([timeoutSignal, ...(signal ? [signal] : [])]);
    let joinAttempted = false;
    let lockToken = null;
    this.update(keyHash, taskId, { phase: 'joining', position: null, queueSize: null, greeting: null, cancelable: true });
    try {
      queueSignal.throwIfAborted();
      joinAttempted = true;
      const joined = await this.post('/join-queue', { ...common, greeting: String(greeting).trim().slice(0, 15) || null }, queueUrl, queueSignal);
      lockToken = joined.lock_token || null;
      queueSignal.throwIfAborted();
      this.update(keyHash, taskId, {
        phase: joined.position === 0 && lockToken ? 'ready' : 'waiting',
        position: normalizeCloudQueueCount(joined.position),
        queueSize: normalizeCloudQueueCount(joined.queue_size),
        cancelable: true,
      });
      if (joined.position === 0 && lockToken) return { ...common, lockToken, serviceUrl: queueUrl };
      while (true) {
        await delay(this.pollIntervalMs, queueSignal);
        const query = new URLSearchParams(common).toString();
        const status = await readQueueJson(await this.requestRemote(`${queueUrl}/my-turn?${query}`, {
          signal: AbortSignal.any([queueSignal, AbortSignal.timeout(15_000)]),
        }));
        lockToken = status.lock_token || null;
        queueSignal.throwIfAborted();
        if (status.is_my_turn && status.lock_token) {
          this.update(keyHash, taskId, { phase: 'ready', position: 0, queueSize: normalizeCloudQueueCount(status.queue_size), cancelable: true });
          return { ...common, lockToken: status.lock_token, serviceUrl: queueUrl };
        }
        this.update(keyHash, taskId, {
          phase: 'waiting',
          position: normalizeCloudQueueCount(status.position),
          queueSize: normalizeCloudQueueCount(status.queue_size),
          greeting: showGreeting ? String(status.current_greeting || '').slice(0, 15) : null,
          cancelable: true,
        });
      }
    } catch (error) {
      // 入队响应丢失也可能已经占位；只尝试清理一次，不能自动重试。
      if (joinAttempted) await this.release({ ...common, lockToken, serviceUrl: queueUrl }, true);
      if (queueSignal.reason === timeoutSignal.reason && timeoutSignal.aborted) {
        throw Object.assign(new Error('公共队列等待超时，请稍后重试'), { status: 504, code: 'CLOUD_QUEUE_TIMEOUT' });
      }
      throw error;
    }
  }

  async release(lock, leave = false) {
    if (!lock) return null;
    const path = leave ? '/leave-queue' : '/complete';
    try {
      await this.post(path, {
        key_hash: lock.key_hash,
        user_id: lock.user_id,
        task_id: lock.task_id,
        lock_token: lock.lockToken || null,
      }, lock.serviceUrl || this.baseUrl);
      return null;
    } catch (error) {
      const cleanupError = '公共队列退出或释放失败，请检查队列状态';
      this.update(lock.key_hash, lock.task_id, { cleanupError });
      console.warn(`[公共队列] ${lock.task_id} 清理失败（未重试）：${error.message}`);
      return cleanupError;
    }
  }
}

export const classifyAitagRemoteTarget = value => {
  let target;
  try { target = new URL(value); } catch { return null; }
  if (target.protocol !== 'https:' || target.username || target.password) return null;
  const hostname = target.hostname.toLowerCase();
  if (hostname === 'aitag.win' && ALLOWED_AITAG_API_PATHS.some(pattern => pattern.test(target.pathname))) return 'json';
  if (hostname === 'ai-img.10118899.xyz' && target.pathname.startsWith('/')) return 'image';
  return null;
};

export const classifyDanbooruRemoteTarget = value => {
  let target;
  try { target = new URL(value); } catch { return null; }
  if (target.protocol !== 'https:' || target.username || target.password) return null;
  const hostname = target.hostname.toLowerCase();
  if (hostname !== 'danbooru.donmai.us' && hostname !== 'safebooru.donmai.us') return null;
  if (target.port && target.port !== '443') return null;
  return ['/posts.json', '/explore/posts/popular.json'].includes(target.pathname) ? 'json' : null;
};

const normalizeIp = value => String(value || '').replace(/^::ffff:/, '');
const isLoopbackIp = value => {
  const ip = normalizeIp(value).toLowerCase();
  return ip === '::1' || ip === 'localhost' || /^127\./.test(ip);
};
const isLoopbackHost = host => {
  if (typeof host !== 'string' || !host) return false;
  const match = host.toLowerCase().match(/^(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/);
  if (!match) return false;
  if (match[2] === undefined) return true;
  const port = Number(match[2]);
  return port >= 1 && port <= 65535;
};
const isLoopbackRequest = req =>
  isLoopbackIp(req?.socket?.remoteAddress) && isLoopbackHost(req?.headers?.host);
export const isPixivConnectionMutationAllowed = req => isLoopbackRequest(req);

const parseCookies = header => Object.fromEntries(String(header || '').split(';').map(part => {
  const index = part.indexOf('=');
  return index < 0 ? ['', ''] : [part.slice(0, index).trim(), part.slice(index + 1).trim()];
}).filter(([key]) => key));

// 仅本进程构造的内部虚拟请求携带该私有 Symbol；外部 HTTP 请求无法伪造。
const INTERNAL_WORKER_REQUEST = Symbol('internalWorkerRequest');

const getForwardHost = req => {
  // 仅内部虚拟请求在缺失 Host 时允许回退回环默认值；真实外部请求缺失 Host 仍回退非回环值，
  // 否则 Worker 会按 URL hostname 误判为本机请求。
  const requestedHost = req.headers?.host || (req?.[INTERNAL_WORKER_REQUEST] ? 'localhost:3000' : 'invalid.local');
  if (isLoopbackIp(req.socket.remoteAddress) || !isLoopbackHost(requestedHost)) return requestedHost;
  const localAddress = normalizeIp(req.socket.localAddress) || '0.0.0.0';
  const port = requestedHost.match(/:(\d+)$/)?.[1] || '3000';
  return `${localAddress.includes(':') ? `[${localAddress}]` : localAddress}:${port}`;
};

const hasValidLanCookie = (req, secret) => {
  if (isLoopbackRequest(req)) return true;
  if (!secret) return false;
  const token = parseCookies(req.headers.cookie)[LAN_ACCESS_COOKIE];
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return false;
  const [expiresAt, nonce, signature] = parts;
  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) <= Date.now() || !nonce || !signature) return false;
  const expected = createHmac('sha256', secret).update(`${expiresAt}.${nonce}`).digest('base64url');
  const left = Buffer.from(expected);
  const right = Buffer.from(signature);
  return left.length === right.length && timingSafeEqual(left, right);
};

const sendJson = (res, status, payload) => {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
};
const LAN_SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
// 网关是手机访问 3000 端口的唯一入口，局域网密码校验/会话签发在这里承载；
// worker 的 /api/lan/unlock 保留给本机直连兜底（其 env.PIN 是启动时快照）。
// 密码每次校验实时读取配置文件，改密后立即生效，无需重启。
const lanAccessAttempts = new Map();

/** 读取局域网配置中的四位密码；文件缺失/损坏按未配置处理。 */
export const readLanPin = async (configFile = LAN_CONFIG_FILE) => {
  try {
    const saved = JSON.parse(await readFile(configFile, 'utf8'));
    if (/^\d{4}$/.test(String(saved.pin || ''))) return String(saved.pin);
  } catch { /* 未生成或损坏：按未配置处理。 */ }
  return null;
};

// 密码与来源列表共用文件，串行合并以免同时保存时互相覆盖。
let lanConfigWrite = Promise.resolve();
const updateLanConfig = (patch, configFile, { recoverMalformed = false, validateCurrent } = {}) => {
  const pending = lanConfigWrite.catch(() => {}).then(async () => {
    await mkdir(dirname(configFile), { recursive: true });
    const current = await readFile(configFile, 'utf8').then(
      text => { try { return JSON.parse(text); } catch (error) { if (recoverMalformed) return {}; throw error; } },
      error => { if (error.code === 'ENOENT') return {}; throw error; }
    );
    if (!current || typeof current !== 'object' || Array.isArray(current)) throw new Error('局域网配置格式无效');
    validateCurrent?.(current);
    const temporary = `${configFile}.tmp`;
    await writeFile(temporary, `${JSON.stringify({ ...current, ...patch }, null, 2)}\n`, 'utf8');
    await rename(temporary, configFile);
  });
  lanConfigWrite = pending;
  return pending;
};

/** 原子写入新密码，保留 secret 与来源配置。 */
export const writeLanPin = async (pin, configFile = LAN_CONFIG_FILE) => {
  if (!/^\d{4}$/.test(String(pin || ''))) {
    throw Object.assign(new Error('局域网密码必须是 4 位数字'), { status: 400 });
  }
  await updateLanConfig({ pin: String(pin) }, configFile, { recoverMalformed: true });
};

/** 来源只包含协议、主机与端口；允许尾斜杠，不接受路径或宽泛匹配。 */
export const normalizeTaggerOrigin = value => {
  if (typeof value !== 'string' || value.length > 512 || !/^https?:\/\/[^/?#\\\s]+\/?$/i.test(value.trim()) || /[*@]/.test(value)) return null;
  try {
    const url = new URL(value.trim());
    if (!url.hostname || url.username || url.password) return null;
    return url.origin;
  } catch { return null; }
};
const validateTaggerRemoteAccess = value => {
  if (!value || typeof value.enabled !== 'boolean' || !Array.isArray(value.origins) || value.origins.length > MAX_REMOTE_ORIGINS) throw Object.assign(new Error('来源配置无效（最多 32 条）'), { status: 400 });
  const origins = value.origins.map(normalizeTaggerOrigin);
  if (origins.some(origin => !origin)) throw Object.assign(new Error('请填写完整的 http(s) 来源，不含路径、账号、查询或通配符'), { status: 400 });
  return { enabled: value.enabled, origins: [...new Set(origins)] };
};
export const readTaggerRemoteAccess = async (configFile = LAN_CONFIG_FILE) => {
  let text;
  try { text = await readFile(configFile, 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return { enabled: false, origins: [] };
    throw error;
  }
  const saved = JSON.parse(text);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('局域网配置格式无效');
  if (!Object.hasOwn(saved, 'taggerRemoteAccess')) return { enabled: false, origins: [] };
  return validateTaggerRemoteAccess(saved.taggerRemoteAccess);
};
export const writeTaggerRemoteAccess = async (value, configFile = LAN_CONFIG_FILE) => {
  const normalized = validateTaggerRemoteAccess(value);
  await updateLanConfig({ taggerRemoteAccess: normalized }, configFile, {
    validateCurrent: current => { if (Object.hasOwn(current, 'taggerRemoteAccess')) validateTaggerRemoteAccess(current.taggerRemoteAccess); },
  });
  return normalized;
};
export const isTaggerOriginAllowed = (req, policy = { enabled: false, origins: [] }) => {
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  // 保留旧客户端无 Origin 的行为；配置写接口另外要求 Origin，不能由此自授权。
  if (!req.headers.origin) return true;
  const origin = normalizeTaggerOrigin(req.headers.origin);
  if (!origin) return false;
  if (origin === normalizeTaggerOrigin(`http://${req.headers.host}`)) return true;
  // 反代须保留 Host；不读取 X-Forwarded-*，白名单也不放行跨主机请求。
  return policy.enabled && policy.origins.includes(origin) && origin === normalizeTaggerOrigin(`https://${req.headers.host}`);
};

export const handleTaggerRemoteAccess = async (req, res, { secret, configFile = LAN_CONFIG_FILE } = {}) => {
  if (!['GET', 'PUT'].includes(req.method)) return sendJson(res, 405, { error: 'Method not allowed' });
  if (!hasValidLanCookie(req, secret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
  let policy;
  try { policy = await readTaggerRemoteAccess(configFile); }
  catch { return sendJson(res, 503, { error: '无法读取来源配置', code: 'TAGGER_REMOTE_ACCESS_READ_FAILED' }); }
  if (req.method === 'GET') return sendJson(res, 200, policy);
  if (!req.headers.origin || !isTaggerOriginAllowed(req, policy)) return sendJson(res, 403, { error: '请从本机页面或已允许的来源修改配置；首次配置可使用 SSH 端口转发' });
  try {
    const payload = await readJsonBody(req, 24 * 1024);
    return sendJson(res, 200, await writeTaggerRemoteAccess(payload, configFile));
  } catch (error) {
    const status = Number(error.status);
    return sendJson(res, status >= 400 && status < 500 ? status : 500, { error: status >= 400 && status < 500 ? error.message : '保存来源配置失败' });
  }
};

/** 与 worker 端 createLanAccessToken 完全一致的令牌格式：expiresAt.nonce.HMAC-SHA256(base64url)。 */
const createLanAccessToken = secret => {
  const expiresAt = Date.now() + LAN_SESSION_MAX_AGE_SECONDS * 1000;
  const nonce = randomUUID();
  const value = `${expiresAt}.${nonce}`;
  const signature = createHmac('sha256', secret).update(value).digest('base64url');
  return `${value}.${signature}`;
};

const getForwardedLanClientIp = req => {
  const headers = req.headers || {};
  const candidates = [
    headers['cf-connecting-ip'],
    headers['x-real-ip'],
    String(headers['x-forwarded-for'] || '').split(',').at(-1),
  ];
  for (const raw of candidates) {
    const candidate = normalizeIp(String(raw || '').trim()).toLowerCase();
    if (isIP(candidate)) return candidate;
  }
  return '';
};

const getLanAttemptKey = req => {
  const remoteAddress = normalizeIp(req.socket?.remoteAddress);
  // 仅当请求来自本机反代/Tunnel（回环 socket 但非回环 Host）时采信反代写入的客户端 IP；
  // 直连局域网请求不能信任可伪造的转发头，避免绕过失败计数锁定。
  if (isLoopbackIp(remoteAddress) && !isLoopbackHost(req.headers?.host)) {
    const forwarded = getForwardedLanClientIp(req);
    if (forwarded) return forwarded;
  }
  return remoteAddress || req.headers?.['user-agent'] || 'lan-device';
};

/** 局域网解锁：本机回环直接放行；远端按配置文件实时密码校验，签发 30 天会话 Cookie。 */
export const handleLanUnlock = async (req, res, { secret, configFile = LAN_CONFIG_FILE } = {}) => {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (isLoopbackRequest(req)) return sendJson(res, 200, { success: true, authorized: true });
  const configuredPin = await readLanPin(configFile);
  if (!configuredPin || !secret || secret.length < 16) {
    return sendJson(res, 503, { error: '局域网访问密码尚未正确配置，请重新启动电脑端服务' });
  }
  const attemptKey = getLanAttemptKey(req);
  const attempt = lanAccessAttempts.get(attemptKey) || { failures: 0, blockedUntil: 0 };
  if (attempt.blockedUntil > Date.now()) {
    return sendJson(res, 429, {
      error: '尝试次数过多，请一分钟后再试',
      code: 'LAN_ACCESS_BLOCKED',
      retryAfter: Math.ceil((attempt.blockedUntil - Date.now()) / 1000),
    });
  }
  const payload = await readJsonBody(req, 4096);
  const pin = String(payload.pin || '');
  if (!/^\d{4}$/.test(pin) || pin !== configuredPin) {
    const failures = attempt.failures + 1;
    const blockedUntil = failures >= 5 ? Date.now() + 60_000 : 0;
    // 失败计数跨锁定周期累计（仅成功解锁时清零），防止按天爆破
    lanAccessAttempts.set(attemptKey, { failures, blockedUntil });
    return sendJson(res, blockedUntil ? 429 : 401, {
      error: blockedUntil ? '连续输错5次，请一分钟后再试' : '密码不正确',
      code: blockedUntil ? 'LAN_ACCESS_BLOCKED' : 'LAN_ACCESS_DENIED',
      attemptsRemaining: blockedUntil ? 0 : 5 - failures,
    });
  }
  lanAccessAttempts.delete(attemptKey);
  const body = Buffer.from(JSON.stringify({ success: true, authorized: true }));
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'Set-Cookie': `${LAN_ACCESS_COOKIE}=${createLanAccessToken(secret)}; Max-Age=${LAN_SESSION_MAX_AGE_SECONDS}; Path=/; HttpOnly; SameSite=Strict`,
  });
  res.end(body);
};

/** 修改局域网密码：需已有授权会话（本机回环直接放行），写入后立即生效。 */
export const handleLanPinUpdate = async (req, res, { secret, configFile = LAN_CONFIG_FILE } = {}) => {
  if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!hasValidLanCookie(req, secret)) {
    return sendJson(res, 401, { error: '需要先通过局域网密码验证才能修改', code: 'LAN_ACCESS_REQUIRED' });
  }
  const payload = await readJsonBody(req, 4096);
  try {
    await writeLanPin(String(payload.pin || ''), configFile);
  } catch (error) {
    return sendJson(res, Number(error.status) || 400, { error: error.message || '密码无效' });
  }
  return sendJson(res, 200, { success: true });
};

export const isLoopbackOrigin = value => {
  try {
    const url = new URL(String(value || ''));
    const host = url.hostname.toLowerCase();
    // 兼容 TauriTavern（Tauri v2 原生 WebView）：Windows 为 http(s)://tauri.localhost，macOS/Linux 为 tauri://localhost。
    if (url.protocol === 'tauri:' && host === 'localhost') return true;
    return (url.protocol === 'http:' || url.protocol === 'https:') && (isLoopbackHost(host) || host === 'tauri.localhost');
  } catch { return false; }
};

const sendBridgeJson = (req, res, status, payload) => {
  const body = Buffer.from(JSON.stringify(payload));
  const origin = isLoopbackOrigin(req.headers.origin) ? req.headers.origin : '';
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
  });
  res.end(body);
};

const readRequestBody = (req, limit) => new Promise((resolve, reject) => {
  const chunks = [];
  let size = 0;
  req.setTimeout(30_000, () => req.destroy(new Error('Request body timed out')));
  req.on('data', chunk => {
    size += chunk.length;
    if (size > limit) {
      req.destroy();
      const error = new Error('Request body is too large');
      error.status = 413;
      reject(error);
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    // body 读完后必须解除 socket 空闲超时：排队等待、上游生成、流式首帧都可能超过 30 秒，
    // 否则连接会被上面设置的空闲超时销毁（非流式路径甚至已扣费却送不出图）。
    req.setTimeout(0);
    resolve(Buffer.concat(chunks, size));
  });
  req.on('error', reject);
});

/** 解析 JSON 请求体；空 body 与非法 JSON 一律按空对象处理，避免未捕获异常击穿进程。 */
const readJsonBody = async (req, limit) => {
  const raw = (await readRequestBody(req, limit)).toString('utf8');
  try {
    return JSON.parse(raw || '{}') || {};
  } catch {
    return {};
  }
};

// 回环转发至本地 Worker 复用 keep-alive 连接池，省去每张缩略图与接口请求的 TCP 反复建连/拆连开销。
const workerLoopbackAgent = new HttpAgent({
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 64,
  maxFreeSockets: 16,
  timeout: 15_000,
});

const requestWorkerJson = (path, req, workerPort, { method = 'GET', body, headers = {}, signal, timeoutMs = 30_000 } = {}) => new Promise((resolve, reject) => {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const upstream = httpRequest({
    hostname: '127.0.0.1', port: workerPort, path, method, signal, agent: workerLoopbackAgent,
    headers: {
      accept: 'application/json', 'content-type': 'application/json', cookie: req.headers.cookie || '',
      host: getForwardHost(req), 'user-agent': req.headers['user-agent'] || 'NAI-Atelier-MediaGateway',
      'x-forwarded-for': normalizeIp(req.socket.remoteAddress),
      'x-nai-client-ip': normalizeIp(req.socket.remoteAddress),
      ...headers,
      ...(payload ? { 'content-length': payload.length } : {}),
    },
  }, async upstreamRes => {
    try {
      const chunks = [];
      for await (const chunk of upstreamRes) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString('utf8');
      let parsed;
      try { parsed = JSON.parse(text || '{}'); } catch { parsed = { error: text || '电脑数据服务返回异常' }; }
      if ((upstreamRes.statusCode || 500) >= 400) {
        const error = new Error(parsed.error || '电脑数据服务请求失败');
        error.status = upstreamRes.statusCode || 500;
        reject(error);
      } else resolve(parsed);
    } catch (error) { reject(error); }
  });
  upstream.setTimeout(timeoutMs, () => upstream.destroy(Object.assign(new Error('电脑数据服务超时'), { code: 'ETIMEDOUT' })));
  upstream.on('error', reject);
  if (payload) upstream.write(payload);
  upstream.end();
});

const AGENT_GATEWAY_ALLOWED_PREFIXES = [
  '/api/nai/generate',
  '/api/nai/augment',
  '/api/nai/upscale',
  '/api/pixiv/',
  '/api/codex/',
  '/api/comic-fonts/',
  '/api/st-chatu8/',
  '/api/st-baibai/',
  '/api/integrations/st-chatu8/',
  '/api/integrations/st-baibai/',
  '/api/image-tagger',
  '/api/comic-inpaint',
  '/api/artist-samples/',
  '/api/tag-dictionary',
  '/api/local-maintenance/',
  '/api/media/cache',
  '/api/media/prewarm',
  '/api/media/history-index/',
  '/api/generation-timeout',
  '/api/lan/',
];

const requestGatewayApi = (path, req, gatewayPort, { method = 'GET', body, rawBody, headers = {}, signal, timeoutMs = 60_000, responseType = 'json' } = {}) => new Promise((resolve, reject) => {
  const safePath = String(path || '');
  if (!safePath.startsWith('/api/') || safePath.includes('..') || !AGENT_GATEWAY_ALLOWED_PREFIXES.some(prefix => safePath === prefix || safePath.startsWith(prefix))) {
    reject(Object.assign(new Error('不允许访问该本地网关接口'), { status: 403 }));
    return;
  }
  const payload = rawBody !== undefined ? Buffer.from(rawBody) : (body === undefined ? null : Buffer.from(JSON.stringify(body)));
  const upstream = httpRequest({
    hostname: '127.0.0.1', port: gatewayPort, path: safePath, method, signal,
    headers: {
      accept: responseType === 'buffer' ? '*/*' : 'application/json',
      ...(rawBody !== undefined ? { 'content-type': headers['content-type'] || 'application/octet-stream' } : { 'content-type': 'application/json' }),
      cookie: req.headers.cookie || '',
      ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
      host: `127.0.0.1:${gatewayPort}`,
      origin: `http://127.0.0.1:${gatewayPort}`,
      'user-agent': req.headers['user-agent'] || 'NAI-Atelier-MediaGateway',
      ...(isLoopbackIp(req.socket.remoteAddress) ? { 'x-nai-local-control': 'true' } : {}),
      ...headers,
      ...(payload ? { 'content-length': payload.length } : {}),
    },
  }, async upstreamRes => {
    try {
      const chunks = [];
      for await (const chunk of upstreamRes) chunks.push(chunk);
      const buffer = Buffer.concat(chunks);
      const status = upstreamRes.statusCode || 500;
      if (status >= 400) {
        let parsed;
        try { parsed = JSON.parse(buffer.toString('utf8') || '{}'); } catch { parsed = { error: buffer.toString('utf8') || '本地网关服务请求失败' }; }
        const error = new Error(parsed.error || '本地网关服务请求失败');
        error.status = status;
        error.code = parsed.code;
        reject(error);
        return;
      }
      if (responseType === 'buffer') {
        resolve({ buffer, contentType: String(upstreamRes.headers['content-type'] || 'application/octet-stream'), headers: upstreamRes.headers });
        return;
      }
      const text = buffer.toString('utf8');
      try { resolve(JSON.parse(text || '{}')); } catch { resolve({ raw: text }); }
    } catch (error) { reject(error); }
  });
  upstream.setTimeout(timeoutMs, () => upstream.destroy(Object.assign(new Error('本地网关服务超时'), { code: 'ETIMEDOUT' })));
  upstream.on('error', reject);
  if (payload) upstream.write(payload);
  upstream.end();
});

const requestTagDictionaryService = ({ path: servicePath, method = 'POST', body, timeoutMs = 10_000 }) => new Promise((resolve, reject) => {
  const payload = body ? Buffer.from(body) : null;
  const upstream = httpRequest({
    hostname: '127.0.0.1', port: Number(process.env.NAI_TAG_UPDATE_PORT || 3002), path: servicePath, method,
    headers: {
      accept: 'application/json',
      ...(payload ? { 'content-type': 'application/octet-stream', 'content-length': payload.length } : {}),
      origin: `http://localhost:${Number(process.env.NAI_GATEWAY_PORT || 3000)}`,
      'x-nai-local-control': 'true',
    },
  }, async upstreamRes => {
    const chunks = [];
    for await (const chunk of upstreamRes) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    let parsed;
    try { parsed = JSON.parse(raw || '{}'); } catch { parsed = { error: raw || 'Tag更新服务返回异常' }; }
    if ((upstreamRes.statusCode || 500) >= 400) reject(Object.assign(new Error(parsed.error || 'Tag更新服务请求失败'), { status: upstreamRes.statusCode || 500 }));
    else resolve(parsed);
  });
  upstream.setTimeout(timeoutMs, () => upstream.destroy(new Error('Tag更新服务超时')));
  upstream.on('error', error => reject(Object.assign(new Error(`Tag更新服务不可用：${error.message}`), { status: 503 })));
  if (payload) upstream.write(payload);
  upstream.end();
});

const requestTagDictionaryControl = method => requestTagDictionaryService({ path: '/tag-dictionary', method });
// 手动导入把用户自备的 tag.sqlite 原样转给本地 Tag 更新服务，由它校验并生成词库。
const TAG_DICTIONARY_IMPORT_LIMIT = 256 * 1024 * 1024;
export const requestTagDictionaryImport = body => requestTagDictionaryService({ path: '/tag-dictionary/import', method: 'POST', body, timeoutMs: 30_000 });
export const requestTagDictionaryDelete = () => requestTagDictionaryService({ path: '/tag-dictionary/delete', method: 'POST' });

export const normalizeVibeStrengths = slots => {
  const values = slots.map(slot => Number.isFinite(slot.strength) ? slot.strength : 0);
  const total = values.reduce((sum, value) => sum + Math.abs(value), 0);
  return values.length > 1 && total > 1 ? values.map(value => value / total) : values;
};

const PRECISE_REFERENCE_CANVASES = [
  { width: 1024, height: 1536 },
  { width: 1472, height: 1472 },
  { width: 1536, height: 1024 },
];

export const selectPreciseReferenceCanvas = (width, height) => {
  const ratio = Math.max(1, Number(width) || 1) / Math.max(1, Number(height) || 1);
  const selected = PRECISE_REFERENCE_CANVASES.reduce((best, candidate) => {
    const distance = Math.abs(Math.log(ratio / (candidate.width / candidate.height)));
    return distance < best.distance ? { ...candidate, distance } : best;
  }, { ...PRECISE_REFERENCE_CANVASES[0], distance: Number.POSITIVE_INFINITY });
  return { width: selected.width, height: selected.height };
};

const preparePreciseReferenceImage = async (key, buffer, mode = 'resize') => {
  const cached = preciseReferenceImageCache.get(key);
  if (cached) {
    preciseReferenceImageCache.delete(key);
    preciseReferenceImageCache.set(key, cached);
    return cached.data;
  }
  if (preciseReferenceImageJobs.has(key)) return preciseReferenceImageJobs.get(key);
  const job = (async () => {
    const { default: sharp } = await import('sharp');
    const source = sharp(buffer, { failOn: 'warning', limitInputPixels: 100_000_000 }).rotate();
    const metadata = await source.metadata();
    if (!metadata.width || !metadata.height) throw new Error('精准参考图片尺寸无效');
    let pipeline = source;
    if (mode === 'bucket') {
      const bucket = selectPreciseReferenceBucket(metadata.width, metadata.height);
      if (!bucket.unchanged) {
        pipeline = source
          .resize({ width: bucket.resizeWidth, height: bucket.resizeHeight, fit: 'fill' })
          .extract({ left: bucket.left, top: bucket.top, width: bucket.width, height: bucket.height });
      }
    } else if (mode === 'resize') {
      const canvas = selectPreciseReferenceCanvas(metadata.width, metadata.height);
      pipeline = source.resize({ width: canvas.width, height: canvas.height, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 1 } });
    }
    const output = await pipeline
      .png({ compressionLevel: 7, adaptiveFiltering: true })
      .toBuffer();
    const data = output.toString('base64');
    const size = output.length;
    while (preciseReferenceImageCacheSize + size > PRECISE_REFERENCE_CACHE_LIMIT && preciseReferenceImageCache.size) {
      const oldestKey = preciseReferenceImageCache.keys().next().value;
      const oldest = preciseReferenceImageCache.get(oldestKey);
      preciseReferenceImageCache.delete(oldestKey);
      preciseReferenceImageCacheSize -= oldest.size;
    }
    if (size <= PRECISE_REFERENCE_CACHE_LIMIT) {
      preciseReferenceImageCache.set(key, { data, size });
      preciseReferenceImageCacheSize += size;
    }
    return data;
  })().finally(() => preciseReferenceImageJobs.delete(key));
  preciseReferenceImageJobs.set(key, job);
  return job;
};

const clampRange = (value, fallback, minimum, maximum) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(minimum, Math.min(maximum, numeric)) : fallback;
};

const stripImageDataUrl = value => {
  const input = String(value || '');
  const match = input.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  return match ? { mimeType: match[1].toLowerCase(), data: match[2].replace(/\s+/g, '') } : { data: input.replace(/\s+/g, '') };
};

/** Build official NovelAI Precise Reference fields from trusted Worker data. */
export const buildPreciseReferenceParameters = (slots, resolvedAssets, options = {}) => {
  if (!Array.isArray(slots) || !slots.length) return {};
  if (slots.length > 16) throw new Error('一次最多使用 16 个精准参考');
  if (!Array.isArray(resolvedAssets) || resolvedAssets.length !== slots.length) throw new Error('精准参考图片数量不一致');
  const supportsOutfitReferences = options.supportsOutfitReferences === true;
  const supportsFidelity = options.supportsFidelity !== false;
  const maxStrength = Math.max(2, Number(options.strengthMax) || 2);
  const images = resolvedAssets.map((item, index) => {
    const parsed = stripImageDataUrl(item?.imageData ?? item?.data);
    const mimeType = String(item?.mimeType || parsed.mimeType || '').toLowerCase();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) throw new Error(`精准参考 ${index + 1} 的图片格式不受支持`);
    if (!parsed.data || parsed.data.length < 100) throw new Error(`精准参考 ${index + 1} 的图片缺失或已损坏`);
    return parsed.data;
  });
  const descriptions = slots.map((slot, index) => {
    const baseCaption = resolvePreciseReferenceCaption(slot, supportsOutfitReferences);
    if (!baseCaption) throw new Error(`精准参考 ${index + 1} 的参考类型无效`);
    return { caption: { base_caption: baseCaption, char_captions: [] }, legacy_uc: false };
  });
  // NovelAI's numeric inputs accept values below zero when entered directly.
  // Keep the UI's conservative lower guard while honoring model strength cap
  // (2 on V4.5, 5 on V5) and pinning fidelity=1 when fidelity is disabled (V5).
  const fidelity = slots.map(slot => supportsFidelity ? clampRange(slot?.fidelity, 0.6, -1, 2) : 1);
  return {
    director_reference_images: images,
    director_reference_descriptions: descriptions,
    director_reference_information_extracted: slots.map(slot => clampRange(slot?.informationExtracted, 1, 0, 1)),
    director_reference_strength_values: slots.map(slot => clampRange(slot?.strength, 0.6, -1, maxStrength)),
    director_reference_secondary_strength_values: fidelity.map(value => 1 - value),
  };
};

/**
 * 第三方生图网关（中转站）通常只接受与官方网页端一致的缓存形式 `director_reference_images_cached`，
 * 拒收原始 `director_reference_images`。改写为缓存形式并且每张都附带原图数据，不依赖网关侧缓存命中；
 * 缓存键沿用 Vibe 的本机 HMAC，不暴露图片内容。官方直连保持原始字段不变。
 */
/** 官方已确认收下的参考图缓存键；只有这些键在下次请求里省掉原图数据。 */
const confirmedNovelAiPreciseReferenceKeys = new Set();

/** 构造 `director_reference_images_cached`，与官方网页端一致：未确认的键附带原图数据。 */
export const buildCachedPreciseReferences = (images, includeDataFor = null) => images.map(data => {
  const cacheSecretKey = getVibeCacheSecretKey(data);
  const includeData = includeDataFor
    ? includeDataFor.has(cacheSecretKey)
    : !confirmedNovelAiPreciseReferenceKeys.has(cacheSecretKey);
  return {
    cache_secret_key: cacheSecretKey,
    ...(includeData ? { data } : {}),
  };
});

export const toCachedPreciseReferenceParameters = (parameters, options = {}) => {
  const images = parameters?.director_reference_images;
  if (!Array.isArray(images) || !images.length) return parameters;
  // 成员网关不依赖远端缓存，始终附带原图；官方直连按已确认的缓存键省掉重复上传。
  parameters.director_reference_images_cached = options.reuseServerCache
    ? buildCachedPreciseReferences(images)
    : images.map(data => ({ cache_secret_key: getVibeCacheSecretKey(data), data }));
  delete parameters.director_reference_images;
  return parameters;
};

/** 官方已确认收下的底图缓存键；只有这些键在下次请求里省掉原图数据。 */
const confirmedNovelAiBaseImageKeys = new Set();

/** 官方网页端对底图、蒙版与单张参考图各带一个缓存键，字段名与 `applyCacheTransformation` 一致。 */
const BASE_IMAGE_CACHE_FIELDS = [
  { field: 'image', keyField: 'image_cache_secret_key' },
  { field: 'mask', keyField: 'mask_cache_secret_key' },
  { field: 'reference_image', keyField: 'reference_image_cache_secret_key' },
];

/**
 * 底图也走官方服务端缓存：首次带原图外加键，确认过的键之后只发键。
 * 实测没存过的键会回 400 INVALID_CACHE_KEYS，重试时补回原图即可。
 */
export const toCachedBaseImageParameters = (parameters, { reuseServerCache = false } = {}) => {
  const omitted = new Set();
  for (const { field, keyField } of BASE_IMAGE_CACHE_FIELDS) {
    const data = parameters?.[field];
    if (typeof data !== 'string' || !data) continue;
    const cacheSecretKey = getVibeCacheSecretKey(data);
    parameters[keyField] = cacheSecretKey;
    if (!reuseServerCache || !confirmedNovelAiBaseImageKeys.has(cacheSecretKey)) continue;
    delete parameters[field];
    omitted.add(cacheSecretKey);
  }
  return omitted;
};

/** 第三方生图网关可能没有 `/user/subscription`：仅把明确的“接口不存在”视为额度未知，鉴权失败、网络错误仍按失败处理。 */export const isSubscriptionUnsupported = (gatewayUrl, status) => Boolean(gatewayUrl) && [404, 405, 501].includes(Number(status));

/** Remove every browser-controlled Precise Reference field before rebuilding it. */
export const clearPreciseReferenceParameters = parameters => {
  for (const key of [
    '_local_character_references',
    'director_reference_images',
    'director_reference_images_cached',
    'director_reference_descriptions',
    'director_reference_information_extracted',
    'director_reference_strength_values',
    'director_reference_secondary_strength_values',
  ]) delete parameters[key];
  return parameters;
};

/** 判断模型是否受官方同步得到的 Opus 免费额度限制。 */
export const isNaiUsageLimitedModel = (model, runtime = getNaiRuntime()) =>
  typeof model === 'string' && runtime.usageLimitedModels.includes(model);

const getNaiModelCapability = (model, runtime = getNaiRuntime()) => {
  const id = String(model || '').trim();
  const baseline = DEFAULT_NAI_MODEL_CAPABILITIES[id]
    || (id.endsWith('-inpainting') ? DEFAULT_NAI_MODEL_CAPABILITIES[id.slice(0, -'-inpainting'.length)] : undefined);
  const direct = runtime.modelCapabilities?.[id]
    || (id.endsWith('-inpainting') ? runtime.modelCapabilities?.[id.slice(0, -'-inpainting'.length)] : undefined);
  if (direct && baseline) return { ...baseline, ...direct };
  return direct || baseline;
};

/** 将实际请求字段交给前后台共用计费函数；本地扣减仍属于估算。 */
const billingForPayload = (payload, runtime, opusSubscriber, usageExhausted) => {
  const p = payload?.parameters || {};
  return estimateNaiBilling({
    width: p.width, height: p.height, steps: p.steps, samples: p.n_samples,
    image: Boolean(p.image) || payload?.action === 'img2img',
    mask: Boolean(p.mask) || payload?.action === 'infill',
    strength: p.mask ? p.inpaintImg2ImgStrength ?? 1 : p.image ? p.strength ?? 1 : 1,
    sm: p.sm, sm_dyn: p.sm_dyn,
    referenceCount: Array.isArray(p.director_reference_images_cached) ? p.director_reference_images_cached.length
      : Array.isArray(p.director_reference_images) ? p.director_reference_images.length : 0,
    vibeCount: Array.isArray(p.reference_image_multiple_cached) ? p.reference_image_multiple_cached.length
      : Array.isArray(p.reference_image_multiple) ? p.reference_image_multiple.length : 0,
  }, payload?.model || 'nai-diffusion-4-5-full', runtime, opusSubscriber, usageExhausted);
};

export const estimateNovelAiGenerationCost = (payload, opusUsageExhausted = false, opusSubscriber = false) =>
  billingForPayload(payload, getNaiRuntime(), opusSubscriber, opusUsageExhausted).cost;

/** 成功后统计同 Key 的估算点数及受限模型免费档张数，编辑与文生图共用资格。 */
export const computeGenerationPersonalUsage = (payload, estimatedCost, usageExhausted, runtime = getNaiRuntime(), generationSucceeded = true, opusSubscriber = false) => {
  if (!generationSucceeded) return { anlasDelta: 0, opusImagesDelta: 0 };
  return {
    anlasDelta: Math.max(0, Math.floor(Number(estimatedCost) || 0)),
    opusImagesDelta: billingForPayload(payload, runtime, opusSubscriber, usageExhausted).opusImages,
  };
};

/** 唯一凭据只在本次成功产物内复用；只补交本地事务，不重试生图或恢复旧账。 */
const commitNaiAccounting = async (req, workerPort, input) => {
  // 生图完成后标记该 Key 为待后台刷新（在成图后异步更新，避免阻塞下次点击发车）。
  if (req?.headers?.authorization) {
    novelAiSubscriptionFetchedAt.set(req.headers.authorization, 0);
    novelAiSubscriptionDirty.add(req.headers.authorization);
  }
  const body = { receiptId: randomUUID(), ...input };
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await requestWorkerJson('/api/nai-accounting', req, workerPort, { method: 'POST', body, timeoutMs: 5000 });
      if (result?.receiptId !== body.receiptId || result.budget !== null && (!Number.isFinite(result.budget?.remaining) || result.budget.remaining < 0)) {
        throw new Error('本地结算回执无效');
      }
      return result.budget;
    } catch (error) {
      const transient = [502, 503, 504].includes(error.status) || ['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT'].includes(error.code);
      if (!transient || attempt >= 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
    }
  }
};

// 只返回阶段和状态，不把 Key、请求正文或数据库异常原文带入提示与日志。
const describeAccountingFailure = (stage, cause) => {
  const reason = Number.isInteger(cause?.status) ? `HTTP ${cause.status}`
    : cause?.code === 'ETIMEDOUT' ? '本地服务超时'
    : ['ECONNRESET', 'ECONNREFUSED', 'EPIPE'].includes(cause?.code) ? '本地服务连接中断' : '未收到有效回执';
  const message = `${stage}失败（${reason}）`;
  console.warn(`[nai-accounting] ${message}`);
  return message;
};

export class VibeEncodingMemoryCache {
  constructor(limit = VIBE_ENCODING_CACHE_LIMIT) {
    this.limit = limit;
    this.total = 0;
    this.entries = new Map();
    this.inFlight = new Map();
  }

  async get(key, loader) {
    const cached = this.entries.get(key);
    if (cached) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached.value;
    }
    if (this.inFlight.has(key)) return this.inFlight.get(key);
    const promise = Promise.resolve().then(loader).then(value => {
      const encoding = String(value?.encoding || '');
      const size = Buffer.byteLength(encoding, 'base64');
      if (encoding && size > 0 && size <= this.limit) {
        while (this.total + size > this.limit && this.entries.size) {
          const oldestKey = this.entries.keys().next().value;
          const oldest = this.entries.get(oldestKey);
          this.entries.delete(oldestKey);
          this.total -= oldest.size;
        }
        this.entries.set(key, { value, size });
        this.total += size;
      }
      return value;
    }).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }
}

const vibeEncodingMemoryCache = new VibeEncodingMemoryCache();

export const getVibeCacheSecretKey = encoding => createHmac('sha256', vibeCacheHmacSecret)
  .update(String(encoding || ''))
  .digest('hex');

export const buildCachedVibeReferences = (encodings, includeDataFor = null) => encodings.map(encoding => {
  const cacheSecretKey = getVibeCacheSecretKey(encoding);
  const includeData = includeDataFor
    ? includeDataFor.has(cacheSecretKey)
    : !confirmedNovelAiVibeCacheKeys.has(cacheSecretKey);
  return {
    cache_secret_key: cacheSecretKey,
    ...(includeData ? { data: encoding } : {}),
  };
});

export const parseInvalidVibeCacheKeys = async response => {
  if (response.status !== 400) return null;
  const text = await response.text();
  try {
    const payload = JSON.parse(text);
    if (payload?.message === 'INVALID_CACHE_KEYS' && Array.isArray(payload?.details?.invalidKeys)) {
      return { invalidKeys: new Set(payload.details.invalidKeys.map(String)), text };
    }
  } catch {
    // The caller will return the original non-JSON error body.
  }
  return { invalidKeys: null, text };
};

export const fetchNovelAiGeneration = (payload, authorization, signal = AbortSignal.timeout(300_000), requestRemote = fetch, targetUrl = NAI_GENERATE_URL) => requestRemote(targetUrl, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': authorization,
  },
  body: JSON.stringify(payload),
  signal,
  ...(targetUrl !== NAI_GENERATE_URL ? { redirect: 'error' } : {}),
});

export const fetchNovelAiGenerationStream = (payload, authorization, signal = AbortSignal.timeout(300_000), requestRemote = fetch, targetUrl = NAI_GENERATE_STREAM_URL) => requestRemote(targetUrl, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': authorization,
    'Accept': 'text/event-stream',
  },
  body: JSON.stringify(payload),
  signal,
  ...(targetUrl !== NAI_GENERATE_STREAM_URL ? { redirect: 'error' } : {}),
});

const sniffBinaryImageMime = bytes => {
  if (!bytes || bytes.length < 12) return '';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  return '';
};

const readMsgpackValue = (buffer, start, end, depth = 0) => {
  if (depth > 16 || start >= end) throw new Error('MsgPack 数据无效或超出范围');
  const tag = buffer[start];
  let offset = start + 1;
  const requireBytes = count => {
    if (offset + count > end) throw new Error('MsgPack 数据被截断');
    const pos = offset;
    offset += count;
    return pos;
  };
  if (tag <= 0x7f) return { value: tag, next: offset };
  if (tag >= 0xe0) return { value: tag - 256, next: offset };
  if ((tag & 0xe0) === 0xa0) {
    const len = tag & 0x1f;
    const pos = requireBytes(len);
    return { value: buffer.toString('utf8', pos, pos + len), next: offset };
  }
  if ((tag & 0xf0) === 0x80 || tag === 0xde || tag === 0xdf) {
    const count = tag === 0xde ? buffer.readUInt16BE(requireBytes(2))
      : tag === 0xdf ? buffer.readUInt32BE(requireBytes(4))
      : tag & 0x0f;
    const map = {};
    for (let i = 0; i < count; i++) {
      const k = readMsgpackValue(buffer, offset, end, depth + 1);
      const v = readMsgpackValue(buffer, k.next, end, depth + 1);
      offset = v.next;
      if (typeof k.value === 'string' && k.value !== '__proto__' && k.value !== 'constructor' && k.value !== 'prototype') {
        map[k.value] = v.value;
      }
    }
    return { value: map, next: offset };
  }
  if ((tag & 0xf0) === 0x90 || tag === 0xdc || tag === 0xdd) {
    const count = tag === 0xdc ? buffer.readUInt16BE(requireBytes(2))
      : tag === 0xdd ? buffer.readUInt32BE(requireBytes(4))
      : tag & 0x0f;
    const items = [];
    for (let i = 0; i < count; i++) {
      const item = readMsgpackValue(buffer, offset, end, depth + 1);
      offset = item.next;
      items.push(item.value);
    }
    return { value: items, next: offset };
  }
  switch (tag) {
    case 0xc0: return { value: null, next: offset };
    case 0xc2: return { value: false, next: offset };
    case 0xc3: return { value: true, next: offset };
    case 0xc4: { const len = buffer[requireBytes(1)]; const pos = requireBytes(len); return { value: buffer.subarray(pos, pos + len), next: offset }; }
    case 0xc5: { const len = buffer.readUInt16BE(requireBytes(2)); const pos = requireBytes(len); return { value: buffer.subarray(pos, pos + len), next: offset }; }
    case 0xc6: { const len = buffer.readUInt32BE(requireBytes(4)); const pos = requireBytes(len); return { value: buffer.subarray(pos, pos + len), next: offset }; }
    case 0xca: return { value: buffer.readFloatBE(requireBytes(4)), next: offset };
    case 0xcb: return { value: buffer.readDoubleBE(requireBytes(8)), next: offset };
    case 0xcc: return { value: buffer[requireBytes(1)], next: offset };
    case 0xcd: return { value: buffer.readUInt16BE(requireBytes(2)), next: offset };
    case 0xce: return { value: buffer.readUInt32BE(requireBytes(4)), next: offset };
    case 0xcf: return { value: Number(buffer.readBigUInt64BE(requireBytes(8))), next: offset };
    case 0xd0: return { value: buffer.readInt8(requireBytes(1)), next: offset };
    case 0xd1: return { value: buffer.readInt16BE(requireBytes(2)), next: offset };
    case 0xd2: return { value: buffer.readInt32BE(requireBytes(4)), next: offset };
    case 0xd3: return { value: Number(buffer.readBigInt64BE(requireBytes(8))), next: offset };
    case 0xd9: { const len = buffer[requireBytes(1)]; const pos = requireBytes(len); return { value: buffer.toString('utf8', pos, pos + len), next: offset }; }
    case 0xda: { const len = buffer.readUInt16BE(requireBytes(2)); const pos = requireBytes(len); return { value: buffer.toString('utf8', pos, pos + len), next: offset }; }
    case 0xdb: { const len = buffer.readUInt32BE(requireBytes(4)); const pos = requireBytes(len); return { value: buffer.toString('utf8', pos, pos + len), next: offset }; }
    case 0xd4: requireBytes(2); return { value: null, next: offset };
    case 0xd5: requireBytes(3); return { value: null, next: offset };
    case 0xd6: requireBytes(5); return { value: null, next: offset };
    case 0xd7: requireBytes(9); return { value: null, next: offset };
    case 0xd8: requireBytes(17); return { value: null, next: offset };
    case 0xc7: { const len = buffer[requireBytes(1)]; requireBytes(1 + len); return { value: null, next: offset }; }
    case 0xc8: { const len = buffer.readUInt16BE(requireBytes(2)); requireBytes(1 + len); return { value: null, next: offset }; }
    case 0xc9: { const len = buffer.readUInt32BE(requireBytes(4)); requireBytes(1 + len); return { value: null, next: offset }; }
    default: throw new Error(`不支持的 MsgPack 类型 0x${tag.toString(16)}`);
  }
};

/**
 * 解析拼车网关 / 官方 MsgPack 流式帧（每帧 4 字节大端长度前缀 + MsgPack Map）。
 * 兼容只含 final 帧的成员网关以及带 intermediate 预览帧的标准 MsgPack 流。
 */
export const parseNovelAiMsgpackStream = buffer => {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const frames = [];
  if (!bytes.length) return frames;
  const firstLen = bytes.length >= 4 ? bytes.readUInt32BE(0) : 0;
  if (firstLen > 0 && 4 + firstLen <= bytes.length) {
    let offset = 0;
    while (offset + 4 <= bytes.length) {
      const length = bytes.readUInt32BE(offset);
      offset += 4;
      if (!length || offset + length > bytes.length) break;
      try {
        const { value } = readMsgpackValue(bytes, offset, offset + length);
        if (value && typeof value === 'object' && !Array.isArray(value)) frames.push(value);
      } catch {
        break;
      }
      offset += length;
    }
    if (frames.length) return frames;
  }
  try {
    const { value } = readMsgpackValue(bytes, 0, bytes.length);
    if (value && typeof value === 'object' && !Array.isArray(value)) frames.push(value);
  } catch { /* 非有效 MsgPack */ }
  return frames;
};

/** 网关只需观察事件名；图片正文保持原字节流转发，避免二次编码。 */
export const createSseEventObserver = onEvent => {
  let buffer = '';
  const emit = frame => {
    const eventLine = frame.split(/\r?\n/).find(line => line.startsWith('event:'));
    onEvent(eventLine ? eventLine.slice(6).trim() || 'message' : 'message');
  };
  return {
    push(text) {
      buffer += text;
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary >= 0) {
        const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)?.[0] || '\n\n';
        emit(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + separator.length);
        boundary = buffer.search(/\r?\n\r?\n/);
      }
    },
    finish() {
      if (buffer.trim()) emit(buffer);
      buffer = '';
    },
  };
};

/** 本机文件管理（存储位置、画师图包）需要系统文件选择器：Windows、macOS，或由桌面安装版主窗口提供。 */
export const localFileManagementPlatform = (platform = process.platform, packaged = process.env.NAI_PACKAGED === '1') => packaged || ['win32', 'darwin'].includes(platform);

export const fetchNovelAiSubscription = async (authorization, signal = AbortSignal.timeout(30_000), requestRemote = fetch, gatewayUrl = '') => {
  if (gatewayUrl) return requestRemote(`${gatewayUrl}/user/subscription`, {
    method: 'GET',
    headers: { 'Authorization': authorization },
    signal,
    redirect: 'error',
  });
  // 逐个官方域名尝试：400 表示该域名已弃用，网络错误表示当前线路不可达，两者都换下一个；
  // 401/403 才是真正的鉴权问题，直接返回让上层报失败。
  let lastFailure;
  for (const url of NAI_SUBSCRIPTION_URLS) {
    try {
      const response = await requestRemote(url, { method: 'GET', headers: { 'Authorization': authorization }, signal });
      if (response.status === 400) { lastFailure = response; continue; }
      return response;
    } catch (error) { lastFailure = error; }
  }
  if (lastFailure instanceof Error) throw lastFailure;
  return lastFailure;
};

// 只读取所选 Key 的接入地址，不把整个保管箱带入请求链。
export const readNaiGatewayUrl = async (req, workerPort) => {
  const connection = await requestWorkerJson('/api/nai-key-vault/connection', req, workerPort, { headers: { authorization: req.headers.authorization || '' } });
  return connection.gatewayUrl || '';
};

const requestGatewayMemberQuota = async (authorization, signal = AbortSignal.timeout(10_000), requestRemote = fetch, gatewayUrl = '') => {
  const base = String(gatewayUrl || '').trim().replace(/\/+$/, '').replace(/\/v1$/i, '');
  if (!base) return { ok: true, unsupported: true, quota: null };
  try {
    const response = await requestRemote(`${base}/api/me/quota`, {
      method: 'GET',
      headers: { 'Authorization': authorization },
      signal,
      redirect: 'error',
    });
    if (!response) return { ok: false, unsupported: false, quota: null };
    if (response.status === 404 || response.status === 405 || response.status === 501) {
      return { ok: true, unsupported: true, quota: null };
    }
    if (!response.ok) return { ok: false, unsupported: false, quota: null };
    const data = await response.json();
    const fairQuota = data?.fairQuota;
    if (!fairQuota || typeof fairQuota !== 'object') return { ok: true, unsupported: true, quota: null };
    const rawCapacity = Number(fairQuota.v5Capacity);
    const capacity = Number.isFinite(rawCapacity) && rawCapacity > 0 && rawCapacity <= 100 ? rawCapacity : undefined;
    const managedWallet = fairQuota.enabled === true && fairQuota.member === true;
    const rawRefillPerDay = fairQuota.v5RefillPerDay !== null && fairQuota.v5RefillPerDay !== undefined ? Number(fairQuota.v5RefillPerDay) : NaN;
    const refillPerDay = Number.isFinite(rawRefillPerDay) && rawRefillPerDay >= 0 ? rawRefillPerDay : undefined;
    const rawFullRefillSeconds = fairQuota.v5FullRefillSeconds !== null && fairQuota.v5FullRefillSeconds !== undefined ? Number(fairQuota.v5FullRefillSeconds) : NaN;
    const fullRefillSeconds = Number.isFinite(rawFullRefillSeconds) && rawFullRefillSeconds >= 0 ? rawFullRefillSeconds : undefined;
    const refillLimited = fairQuota.v5RefillLimited === true;
    if (capacity === undefined && !managedWallet && refillPerDay === undefined && fullRefillSeconds === undefined && !refillLimited) {
      return { ok: true, unsupported: true, quota: null };
    }
    return {
      ok: true,
      unsupported: false,
      quota: {
        ...(capacity !== undefined ? { capacity } : {}),
        ...(managedWallet ? { managedWallet: true } : {}),
        ...(refillPerDay !== undefined ? { refillPerDay } : {}),
        ...(fullRefillSeconds !== undefined ? { fullRefillSeconds } : {}),
        ...(refillLimited ? { refillLimited: true } : {}),
      },
    };
  } catch {
    return { ok: false, unsupported: false, quota: null };
  }
};

export const fetchGatewayMemberQuota = async (authorization, signal = AbortSignal.timeout(10_000), requestRemote = fetch, gatewayUrl = '') =>
  (await requestGatewayMemberQuota(authorization, signal, requestRemote, gatewayUrl)).quota;

const normalizeSubscriptionExpiresAt = (value) => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return undefined;
  const numeric = Number(value);
  const milliseconds = Number.isFinite(numeric)
    ? (numeric < 1e11 ? numeric * 1000 : numeric)
    : Date.parse(String(value));
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return undefined;
  return Math.floor(milliseconds / 1000);
};

/**
 * 只保留前端需要的订阅字段，剥离 paymentProcessorData 等敏感/冗余数据，
 * usage 三个字段与 NovelAI Web 应用的 Opus 限额映射一一对应。
 * 过期或非 Opus 订阅不派发 usage；过期后官方仍可能返回数字，但不能作为免费权益。
 * Paid Anlas 余额独立保留，订阅过期不等于密钥失效。
 */
export const sanitizeNovelAiSubscription = (payload, gatewayUrl = '', gatewayQuota = null) => {
  const usage = payload?.usage;
  const percent = Number(usage?.percent);
  const timeUntilNextPercent = Number(usage?.timeUntilNextPercent);
  const active = payload?.active === true;
  const tier = Number(payload?.tier) || 0;
  const expiresAt = normalizeSubscriptionExpiresAt(payload?.expiresAt);
  const isActiveOpus = active && tier >= 3;
  const balance = payload?.trainingStepsLeft;
  const balanceKnown = balance && Number.isFinite(balance.fixedTrainingStepsLeft) && balance.fixedTrainingStepsLeft >= 0
    && Number.isFinite(balance.purchasedTrainingSteps) && balance.purchasedTrainingSteps >= 0;
  const rawCapacity = gatewayUrl ? Number(gatewayQuota?.capacity ?? usage?.capacity) : NaN;
  const capacity = Number.isFinite(rawCapacity) && rawCapacity > 0 && rawCapacity <= 100 ? rawCapacity : undefined;
  const refillPerDaySource = gatewayQuota?.refillPerDay ?? usage?.refillPerDay;
  const rawRefillPerDay = gatewayUrl && refillPerDaySource !== null && refillPerDaySource !== undefined ? Number(refillPerDaySource) : NaN;
  const refillPerDay = Number.isFinite(rawRefillPerDay) && rawRefillPerDay >= 0 ? rawRefillPerDay : undefined;
  const fullRefillSource = gatewayQuota?.fullRefillSeconds ?? usage?.fullRefillSeconds;
  const rawFullRefillSeconds = gatewayUrl && fullRefillSource !== null && fullRefillSource !== undefined ? Number(fullRefillSource) : NaN;
  const fullRefillSeconds = Number.isFinite(rawFullRefillSeconds) && rawFullRefillSeconds >= 0 ? rawFullRefillSeconds : undefined;
  const refillLimited = Boolean(gatewayUrl && (gatewayQuota?.refillLimited === true || usage?.refillLimited === true));
  const gatewayManagedWallet = Boolean(gatewayUrl && (gatewayQuota?.managedWallet === true || payload?.gatewayManagedWallet === true));
  return {
    ...(gatewayUrl ? { source: 'gateway' } : {}),
    ...(gatewayManagedWallet ? { gatewayManagedWallet: true } : {}),
    tier,
    active,
    ...(expiresAt !== undefined ? { expiresAt } : {}),
    ...(balanceKnown ? { trainingStepsLeft: { fixedTrainingStepsLeft: balance.fixedTrainingStepsLeft, purchasedTrainingSteps: balance.purchasedTrainingSteps } } : {}),
    usage: isActiveOpus && usage && Number.isFinite(percent) ? {
      percent,
      isNegative: usage.isNegative === true,
      timeUntilNextPercent: Number.isFinite(timeUntilNextPercent) ? timeUntilNextPercent : 0,
      ...(capacity !== undefined ? { capacity } : {}),
      ...(refillPerDay !== undefined ? { refillPerDay } : {}),
      ...(fullRefillSeconds !== undefined ? { fullRefillSeconds } : {}),
      ...(refillLimited ? { refillLimited: true } : {}),
    } : undefined,
  };
};

// 复用界面正常查询的订阅；普通生成不额外联网，也不等待官方常量同步。
const GATEWAY_QUOTA_CACHE_TTL = 10 * 60_000;
const SUBSCRIPTION_FAILURE_COOLDOWN_MS = 10_000;
/** 候选最高余额不高于该百分比时（约 17 张 V5 图以内），发车前强制同步核实一次，防意外跌穿 0% 扣 Anlas。 */
const POOL_LOW_QUOTA_SYNC_THRESHOLD = 1.0;
const POOL_IDLE_BG_REFRESH_TTL = 5 * 60_000;
const novelAiSubscriptions = new Map();
const novelAiSubscriptionFetchedAt = new Map();
const novelAiSubscriptionDirty = new Set();
const novelAiGatewayQuotaCache = new Map();
const novelAiGatewayQuotaInFlight = new Map();
const novelAiSubscriptionFailedAt = new Map();
const novelAiSubscriptionInFlight = new Map();
export const cacheNovelAiSubscription = (authorization, subscription) => {
  if (subscription) {
    novelAiSubscriptions.set(authorization, subscription);
    novelAiSubscriptionFetchedAt.set(authorization, Date.now());
    novelAiSubscriptionDirty.delete(authorization);
    novelAiSubscriptionFailedAt.delete(authorization);
  } else {
    novelAiSubscriptions.delete(authorization);
    novelAiSubscriptionFetchedAt.delete(authorization);
    novelAiSubscriptionDirty.delete(authorization);
    novelAiGatewayQuotaCache.delete(authorization);
    novelAiSubscriptionFailedAt.delete(authorization);
    for (const key of novelAiSubscriptionInFlight.keys()) {
      if (key.startsWith(`${authorization}\n`)) novelAiSubscriptionInFlight.delete(key);
    }
    for (const key of novelAiGatewayQuotaInFlight.keys()) {
      if (key.startsWith(`${authorization}\n`)) novelAiGatewayQuotaInFlight.delete(key);
    }
  }
};

const cachedGatewayQuotaFallback = (authorization, gatewayUrl = '') => {
  const cached = novelAiGatewayQuotaCache.get(authorization);
  if (cached && (!gatewayUrl || !cached.gatewayUrl || cached.gatewayUrl === gatewayUrl)) return cached.quota;
  const sub = novelAiSubscriptions.get(authorization);
  if (!sub || sub.source !== 'gateway') return null;
  const usage = sub.usage;
  const quota = {
    ...(usage?.capacity !== undefined ? { capacity: usage.capacity } : {}),
    ...(sub.gatewayManagedWallet ? { managedWallet: true } : {}),
    ...(usage?.refillPerDay !== undefined ? { refillPerDay: usage.refillPerDay } : {}),
    ...(usage?.fullRefillSeconds !== undefined ? { fullRefillSeconds: usage.fullRefillSeconds } : {}),
    ...(usage?.refillLimited ? { refillLimited: true } : {}),
  };
  return Object.keys(quota).length ? quota : null;
};

/** 合并同 Key 在途订阅查询并复用静态配额缓存，避免生图前重复请求 /user/subscription 与 /api/me/quota。 */
const probeNovelAiSubscription = async (authorization, {
  gatewayUrl = '',
  requestRemote = fetch,
  includeGatewayQuota = false,
  forceGatewayQuota = false,
  subTimeoutMs = 30_000,
  quotaTimeoutMs = 10_000,
} = {}) => {
  const inflightKey = `${authorization}\n${gatewayUrl}`;
  let subPromise = novelAiSubscriptionInFlight.get(inflightKey);
  if (!subPromise) {
    subPromise = (async () => {
      try {
        const upstream = await fetchNovelAiSubscription(authorization, AbortSignal.timeout(subTimeoutMs), requestRemote, gatewayUrl);
        if (!upstream.ok) {
          const unsupported = isSubscriptionUnsupported(gatewayUrl, upstream.status);
          if (unsupported) cacheNovelAiSubscription(authorization, null);
          else novelAiSubscriptionFailedAt.set(authorization, Date.now());
          return { ok: false, status: upstream.status, unsupported, payload: null };
        }
        return { ok: true, status: upstream.status, unsupported: false, payload: await upstream.json() };
      } catch (error) {
        novelAiSubscriptionFailedAt.set(authorization, Date.now());
        throw error;
      } finally {
        if (novelAiSubscriptionInFlight.get(inflightKey) === subPromise) {
          novelAiSubscriptionInFlight.delete(inflightKey);
        }
      }
    })();
    novelAiSubscriptionInFlight.set(inflightKey, subPromise);
  }

  const resolveQuota = async () => {
    if (!gatewayUrl) return null;
    if (!includeGatewayQuota && !forceGatewayQuota) return cachedGatewayQuotaFallback(authorization, gatewayUrl);
    const cached = novelAiGatewayQuotaCache.get(authorization);
    const cacheMatchesGateway = cached && (!cached.gatewayUrl || cached.gatewayUrl === gatewayUrl);
    if (!forceGatewayQuota && cacheMatchesGateway && Date.now() - cached.fetchedAt < GATEWAY_QUOTA_CACHE_TTL) {
      return cached.quota;
    }
    let quotaPromise = novelAiGatewayQuotaInFlight.get(inflightKey);
    if (!quotaPromise) {
      quotaPromise = (async () => {
        try {
          return await requestGatewayMemberQuota(authorization, AbortSignal.timeout(quotaTimeoutMs), requestRemote, gatewayUrl);
        } finally {
          if (novelAiGatewayQuotaInFlight.get(inflightKey) === quotaPromise) {
            novelAiGatewayQuotaInFlight.delete(inflightKey);
          }
        }
      })();
      novelAiGatewayQuotaInFlight.set(inflightKey, quotaPromise);
    }
    const result = await quotaPromise;
    if (result.ok) {
      novelAiGatewayQuotaCache.set(authorization, { quota: result.quota, gatewayUrl, fetchedAt: Date.now() });
      return result.quota;
    }
    // /api/me/quota 偶发超时、限流或 5xx 时不覆盖已有车位/钱包缓存，避免界面闪回「本地预算 / 余额」和 1/4 圆环。
    return cachedGatewayQuotaFallback(authorization, gatewayUrl);
  };

  const [subResult, gatewayQuota] = await Promise.all([subPromise, resolveQuota()]);
  if (!subResult.ok) return { ...subResult, sanitized: null };
  const sanitized = sanitizeNovelAiSubscription(subResult.payload, gatewayUrl, gatewayQuota);
  cacheNovelAiSubscription(authorization, sanitized);
  return { ...subResult, sanitized };
};

/** 后台批量任务逐张轮询选 Key（与前端满圈率优先口径一致，同分优先轮换避开刚用过的 Key）。 */
export const selectBackendPoolMember = (candidates, lastAuthorization = '', { requireOpusQuota = true } = {}) => {
  const valid = candidates.filter(item => item?.entry && item.entry.billingMode !== 'per-use' && String(item.entry.key || '').trim());
  if (!valid.length) return { ok: false, code: 'pool_empty', message: 'Key 池中还没有可用密钥，请先在全局设置中选择入池密钥或关闭 Key 池' };
  let hadExhausted = false;
  const eligible = [];
  valid.forEach((item, order) => {
    const info = item.info;
    if (!info || info.active !== true || Number(info.tier) < 3) return;
    const usage = info.usage;
    const rawPercent = Number(usage?.percent);
    const remaining = usage && !usage.isNegative && Number.isFinite(rawPercent) ? Math.max(0, rawPercent) : 0;
    const rawCap = Number(usage?.capacity);
    const scale = Number.isFinite(rawCap) && rawCap > 0 ? rawCap : 100;
    const fillRatio = Math.min(100, (remaining / scale) * 100);
    if (requireOpusQuota && (!usage || usage.isNegative === true || remaining <= 0)) {
      hadExhausted = true;
      return;
    }
    const authorization = `Bearer ${String(item.entry.key).trim()}`;
    eligible.push({ entry: item.entry, info, authorization, fillRatio, remaining, order, isLast: authorization === lastAuthorization });
  });
  if (!eligible.length) {
    if (hadExhausted) return { ok: false, code: 'pool_exhausted', message: 'Key 池中所有可用密钥的 Opus 额度均已耗尽，已停止后续生成（未消耗 Anlas）' };
    return { ok: false, code: 'pool_unavailable', message: 'Key 池中当前没有可用的 Opus 密钥，已停止后续生成' };
  }
  eligible.sort((a, b) => {
    if (Math.abs(b.fillRatio - a.fillRatio) > 1e-6) return b.fillRatio - a.fillRatio;
    if (Math.abs(b.remaining - a.remaining) > 1e-6) return b.remaining - a.remaining;
    if (a.isLast !== b.isLast) return a.isLast ? 1 : -1;
    return a.order - b.order;
  });
  return { ok: true, ...eligible[0] };
};

/**
 * 助手读取官方点数与 Opus 额度：与侧栏 Anlas／Opus 行同源，
 * 用调用方请求头里的 Key 查询，不把 Key 返回给模型。
 */
export const readNaiBalanceForRequest = async (req, workerPort, { requestRemote = fetch } = {}) => {
  const authorization = String(req?.headers?.authorization || '');
  if (!authorization.startsWith('Bearer ')) return { available: false, reason: '当前请求没有携带 NovelAI Key；请先在全局设置配置 Key 再读取官方点数' };
  try {
    const gatewayUrl = await readNaiGatewayUrl(req, workerPort);
    const result = await probeNovelAiSubscription(authorization, {
      gatewayUrl,
      requestRemote,
      includeGatewayQuota: true,
      forceGatewayQuota: true,
    });
    if (!result.ok) return { available: false, reason: gatewayUrl ? '网关点数查询失败' : 'NovelAI 订阅信息获取失败', status: result.status };
    const payload = result.sanitized;
    const balance = payload?.trainingStepsLeft;
    const usage = payload?.usage;
    return {
      available: true,
      source: payload?.source === 'gateway' ? 'gateway' : 'official',
      ...(payload?.gatewayManagedWallet ? { gatewayManagedWallet: true } : {}),
      tier: payload?.tier ?? null,
      active: payload?.active === true,
      points: balance ? balance.fixedTrainingStepsLeft + balance.purchasedTrainingSteps : null,
      subscribedPoints: balance ? balance.fixedTrainingStepsLeft : null,
      purchasedPoints: balance ? balance.purchasedTrainingSteps : null,
      opus: usage && Number.isFinite(Number(usage.percent)) ? {
        percent: Number(usage.percent),
        isNegative: usage.isNegative === true,
        timeUntilNextPercent: usage.timeUntilNextPercent ?? null,
        ...(usage.capacity !== undefined ? { capacity: usage.capacity } : {}),
        ...(usage.refillPerDay !== undefined ? { refillPerDay: usage.refillPerDay } : {}),
        ...(usage.fullRefillSeconds !== undefined ? { fullRefillSeconds: usage.fullRefillSeconds } : {}),
        ...(usage.refillLimited ? { refillLimited: true } : {}),
      } : null,
      note: payload?.gatewayManagedWallet
        ? 'points 是成员网关独立分配的可用点数，无需额外维护本地 1666 预算。'
        : 'points 是官方账号总点数（订阅赠送 + Paid）；本地预算不随扣费递减，不能当作官方余额。',
    };
  } catch (error) {
    return { available: false, reason: String(error?.message || error).slice(0, 200) };
  }
};

const prepareNovelAiBilling = ({ authorization, runtime = getNaiRuntime() }) => {
  const subscription = novelAiSubscriptions.get(authorization);
  return { runtime, subscription, opusSubscriber: subscription?.active === true && subscription.tier >= 3,
    exhausted: subscription?.usage?.isNegative === true };
};

/** 成功生成统一走这里结算，保证 ZIP 与 SSE 使用同一 Key 隔离和个人用量口径。 */
const settleSuccessfulNovelAiGeneration = async ({ payload, keyHash, req, workerPort, billing }) => {
  // 未取得订阅时不猜测本地扣费，官方仍直接处理生成和实际扣费。
  const { runtime, exhausted, opusSubscriber } = billing;
  const estimatedCost = billing.subscription ? billingForPayload(payload, runtime, opusSubscriber, exhausted).cost : undefined;
  const personalUsage = billing.subscription
    ? computeGenerationPersonalUsage(payload, estimatedCost, exhausted, runtime, true, opusSubscriber) : undefined;
  const images = Math.max(1, Math.floor(Number(payload.parameters?.n_samples) || 1));
  try {
    const anlasBudget = await commitNaiAccounting(req, workerPort, { keyHash, action: 'generation', model: payload.model,
      images, cost: estimatedCost, opusImages: personalUsage?.opusImagesDelta });
    return { estimatedCost, personalUsage, anlasBudget, accountingFailed: false };
  } catch (cause) {
    return { estimatedCost, personalUsage, anlasBudget: null, accountingFailed: true,
      accountingError: describeAccountingFailure('本地用量结算', cause) };
  }
};

// ===== NovelAI Web 应用常量自动同步 =====
// 官方未提供这些规则的查询接口（模型清单、Opus 限额换算系数、免费档门槛、
// 成本公式系数均打包在官方 Web 应用 JS 内），因此定期抓取官方页面提取并缓存；
// 提取失败时回退内置默认值，扣费与展示始终有可用数值，官方调整后无需改代码。
const promptPreset = (id, name, extra = {}) => ({ id, name, ...extra });
const clonePromptPresets = presets => presets.map(item => ({ ...item }));
const makeNaiRuntimeCapability = (overrides = {}) => ({
  supportsVibes: false,
  supportsCharacterReferences: false,
  supportsCharacterReferenceInpainting: false,
  supportsOutfitReferences: false,
  supportsCharacterReferenceFidelity: false,
  characterReferenceStrengthMax: 1,
  resizeCharacterReferences: false,
  bucketCharacterReferences: false,
  supportsStreamedResponses: true,
  supportsTransparentBackground: false,
  maxCharacters: 6,
  freeformCharacterPosition: false,
  qualityPresets: [],
  ucPresets: [],
  ...overrides,
});
const QUALITY_V5 = clonePromptPresets([
  promptPreset('standard', 'standard', { suffix: 'very aesthetic, masterpiece, no text' }),
  promptPreset('light', 'light', { suffix: 'very aesthetic, amazing quality, no text' }),
  promptPreset('none', 'none'),
]);
const QUALITY_V45_FULL = clonePromptPresets([
  promptPreset('standard', 'standard', { suffix: 'very aesthetic, masterpiece, no text' }),
  promptPreset('none', 'none'),
]);
const QUALITY_V45_CURATED = clonePromptPresets([
  promptPreset('standard', 'standard', { suffix: 'very aesthetic, masterpiece, no text, -0.8::feet::, rating:general' }),
  promptPreset('none', 'none'),
]);
const QUALITY_V4_FULL = clonePromptPresets([
  promptPreset('standard', 'standard', { suffix: 'no text, best quality, very aesthetic, absurdres' }),
  promptPreset('none', 'none'),
]);
const QUALITY_V4_CURATED = clonePromptPresets([
  promptPreset('standard', 'standard', { suffix: 'rating:general, best quality, very aesthetic, absurdres' }),
  promptPreset('none', 'none'),
]);
const UC_V5 = clonePromptPresets([
  promptPreset('heavy', 'heavy', { category: 'heavy', prefix: 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page' }),
  promptPreset('light', 'light', { category: 'light', prefix: 'lowres, bad hands, bad anatomy, artistic error, sepia, white haze, worst quality, very displeasing, jpeg artifacts, 0::ai-generated::' }),
  promptPreset('furryFocus', 'furryFocus', { category: 'furry', prefix: '{worst quality}, distracting watermark, unfinished, bad quality, {widescreen}, upscale, {sequence}, {{grandfathered content}}, blurred foreground, chromatic aberration, sketch, everyone, [sketch background], simple, [flat colors], ych (character), outline, multiple scenes, [[horror (theme)]], comic' }),
  promptPreset('humanFocus', 'humanFocus', { category: 'human', prefix: 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page, @_@, mismatched pupils, glowing eyes, bad anatomy' }),
  promptPreset('none', 'none', { category: 'none' }),
]);
const UC_V45_FULL = clonePromptPresets([
  promptPreset('heavy', 'heavy', { category: 'heavy', prefix: 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page' }),
  promptPreset('light', 'light', { category: 'light', prefix: 'lowres, artistic error, scan artifacts, worst quality, bad quality, jpeg artifacts, multiple views, very displeasing, too many watermarks, negative space, blank page' }),
  promptPreset('furryFocus', 'furryFocus', { category: 'furry', prefix: '{worst quality}, distracting watermark, unfinished, bad quality, {widescreen}, upscale, {sequence}, {{grandfathered content}}, blurred foreground, chromatic aberration, sketch, everyone, [sketch background], simple, [flat colors], ych (character), outline, multiple scenes, [[horror (theme)]], comic' }),
  promptPreset('humanFocus', 'humanFocus', { category: 'human', prefix: 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page, @_@, mismatched pupils, glowing eyes, bad anatomy' }),
  promptPreset('none', 'none', { category: 'none' }),
]);
const UC_V45_CURATED = clonePromptPresets([
  promptPreset('heavy', 'heavy', { category: 'heavy', prefix: 'blurry, lowres, upscaled, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, halftone, multiple views, logo, too many watermarks, negative space, blank page' }),
  promptPreset('light', 'light', { category: 'light', prefix: 'blurry, lowres, upscaled, artistic error, scan artifacts, jpeg artifacts, logo, too many watermarks, negative space, blank page' }),
  promptPreset('humanFocus', 'humanFocus', { category: 'human', prefix: 'blurry, lowres, upscaled, artistic error, film grain, scan artifacts, bad anatomy, bad hands, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, halftone, multiple views, logo, too many watermarks, @_@, mismatched pupils, glowing eyes, negative space, blank page' }),
  promptPreset('none', 'none', { category: 'none' }),
]);
const UC_V4_FULL = clonePromptPresets([
  promptPreset('heavy', 'heavy', { category: 'heavy', prefix: 'blurry, lowres, error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, multiple views, logo, too many watermarks, white blank page, blank page' }),
  promptPreset('light', 'light', { category: 'light', prefix: 'blurry, lowres, error, worst quality, bad quality, jpeg artifacts, very displeasing, white blank page, blank page' }),
  promptPreset('none', 'none', { category: 'none' }),
]);
const UC_V4_CURATED = clonePromptPresets([
  promptPreset('heavy', 'heavy', { category: 'heavy', prefix: 'blurry, lowres, error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, logo, dated, signature, multiple views, gigantic breasts, white blank page, blank page' }),
  promptPreset('light', 'light', { category: 'light', prefix: 'blurry, lowres, error, worst quality, bad quality, jpeg artifacts, very displeasing, logo, dated, signature, white blank page, blank page' }),
  promptPreset('none', 'none', { category: 'none' }),
]);
const V5_CAPABILITY = makeNaiRuntimeCapability({
  supportsCharacterReferences: true,
  supportsCharacterReferenceInpainting: false,
  supportsOutfitReferences: true,
  supportsCharacterReferenceFidelity: false,
  characterReferenceStrengthMax: 5,
  resizeCharacterReferences: false,
  bucketCharacterReferences: true,
  maxCharacters: 32,
  freeformCharacterPosition: true,
  supportsTransparentBackground: true,
  qualityPresets: QUALITY_V5,
  ucPresets: UC_V5,
});
const V45_FULL_CAPABILITY = makeNaiRuntimeCapability({
  supportsVibes: true,
  supportsCharacterReferences: true,
  supportsCharacterReferenceInpainting: true,
  supportsOutfitReferences: false,
  supportsCharacterReferenceFidelity: true,
  characterReferenceStrengthMax: 1,
  resizeCharacterReferences: true,
  bucketCharacterReferences: false,
  qualityPresets: QUALITY_V45_FULL,
  ucPresets: UC_V45_FULL,
});
const V45_CURATED_CAPABILITY = makeNaiRuntimeCapability({
  supportsVibes: true,
  supportsCharacterReferences: true,
  supportsCharacterReferenceInpainting: true,
  supportsOutfitReferences: false,
  supportsCharacterReferenceFidelity: true,
  characterReferenceStrengthMax: 1,
  resizeCharacterReferences: true,
  bucketCharacterReferences: false,
  qualityPresets: QUALITY_V45_CURATED,
  ucPresets: UC_V45_CURATED,
});
const V4_FULL_CAPABILITY = makeNaiRuntimeCapability({ supportsVibes: true, qualityPresets: QUALITY_V4_FULL, ucPresets: UC_V4_FULL });
const V4_CURATED_CAPABILITY = makeNaiRuntimeCapability({ supportsVibes: true, qualityPresets: QUALITY_V4_CURATED, ucPresets: UC_V4_CURATED });
const pairNaiRuntimeCapability = (id, capability) => ({ [id]: capability, [`${id}-inpainting`]: capability });
const DEFAULT_NAI_MODEL_CAPABILITIES = {
  ...pairNaiRuntimeCapability('nai-diffusion-5-full', V5_CAPABILITY),
  ...pairNaiRuntimeCapability('nai-diffusion-5-full-medium', { ...V5_CAPABILITY, fixedSettings: { steps: 14, sampler: 'k_euler_ancestral', ucPresetId: 'heavy' } }),
  ...pairNaiRuntimeCapability('nai-diffusion-5-curated', V5_CAPABILITY),
  ...pairNaiRuntimeCapability('nai-diffusion-4-5-full', V45_FULL_CAPABILITY),
  ...pairNaiRuntimeCapability('nai-diffusion-4-5-curated', V45_CURATED_CAPABILITY),
  ...pairNaiRuntimeCapability('nai-diffusion-4-full', V4_FULL_CAPABILITY),
  'nai-diffusion-4-curated-preview': V4_CURATED_CAPABILITY,
  'nai-diffusion-4-curated-inpainting': V4_CURATED_CAPABILITY,
};

export const DEFAULT_NAI_RUNTIME = {
  /** Opus 限额剩余张数换算系数（官方 round(系数 × 百分比)，2026-08 版为 17.3）。 */
  imagesPerPercent: 17.3,
  costCoefficientArea: 2.951823174884865e-6,
  costCoefficientSteps: 5.753298233447344e-7,
  /** Opus 免费档门槛：无角色参考、面积与步数不超过上限。 */
  freeMaxArea: 1_048_576,
  freeMaxSteps: 28,
  billing: DEFAULT_NAI_BILLING,
  models: [
    'nai-diffusion-5-full-medium', 'nai-diffusion-5-full-medium-inpainting',
    'nai-diffusion-5-full', 'nai-diffusion-5-full-inpainting',
    'nai-diffusion-5-curated', 'nai-diffusion-5-curated-inpainting',
    'nai-diffusion-4-5-full', 'nai-diffusion-4-5-full-inpainting',
    'nai-diffusion-4-5-curated', 'nai-diffusion-4-5-curated-inpainting',
    'nai-diffusion-4-full', 'nai-diffusion-4-full-inpainting',
    'nai-diffusion-4-curated-preview',
  ],
  /** 受 Opus 免费限额约束的模型（官方仅对高于 V4.5 的模型启用）。 */
  usageLimitedModels: [
    'nai-diffusion-5-full-medium', 'nai-diffusion-5-full-medium-inpainting',
    'nai-diffusion-5-full', 'nai-diffusion-5-full-inpainting',
    'nai-diffusion-5-curated', 'nai-diffusion-5-curated-inpainting',
  ],
  /** 支持 SSE 中间帧的模型，由官方 streamedResponses 能力位同步。 */
  streamedModels: [
    'nai-diffusion-5-full-medium', 'nai-diffusion-5-full-medium-inpainting',
    'nai-diffusion-5-full', 'nai-diffusion-5-full-inpainting', 'nai-diffusion-5-curated', 'nai-diffusion-5-curated-inpainting',
    'nai-diffusion-4-5-full', 'nai-diffusion-4-5-full-inpainting', 'nai-diffusion-4-5-curated', 'nai-diffusion-4-5-curated-inpainting',
    'nai-diffusion-4-full', 'nai-diffusion-4-full-inpainting', 'nai-diffusion-4-curated-preview',
  ],
  /** NovelAI PNG 的 Source 字段到 API model_version 的精确映射。 */
  metadataModelMappings: {
    'NovelAI Diffusion V5 81E2A1BD': 'nai-diffusion-5-full',
    'NovelAI Diffusion V5 657484A5': 'nai-diffusion-5-full',
    'NovelAI Diffusion V5 0ADF9AB7': 'nai-diffusion-5-full',
    'NovelAI Diffusion V5 93F4BD30': 'nai-diffusion-5-full-medium',
    'NovelAI Diffusion V5 70AB5786': 'nai-diffusion-5-full-medium',
    'NovelAI Diffusion V4.5 4BDE2A90': 'nai-diffusion-4-5-full',
    'NovelAI Diffusion V4.5 1229B44F': 'nai-diffusion-4-5-full',
    'NovelAI Diffusion V4.5 B9F340FD': 'nai-diffusion-4-5-full',
    'NovelAI Diffusion V4.5 F3D95188': 'nai-diffusion-4-5-full',
    'NovelAI Diffusion V4.5 C02D4F98': 'nai-diffusion-4-5-curated',
    'NovelAI Diffusion V4.5 5AB81C7C': 'nai-diffusion-4-5-curated',
    'NovelAI Diffusion V4.5 B5A2A797': 'nai-diffusion-4-5-curated',
    'NovelAI Diffusion V4 5AB81C7C': 'nai-diffusion-4-5-curated',
    'NovelAI Diffusion V4 B5A2A797': 'nai-diffusion-4-5-curated',
    'NovelAI Diffusion V4 37442FCA': 'nai-diffusion-4-full',
    'NovelAI Diffusion V4 4F49EC75': 'nai-diffusion-4-full',
    'NovelAI Diffusion V4 CA4B7203': 'nai-diffusion-4-full',
    'NovelAI Diffusion V4 79F47848': 'nai-diffusion-4-full',
    'NovelAI Diffusion V4 F6302A9D': 'nai-diffusion-4-full',
    'NovelAI Diffusion V4 7ABFFA2A': 'nai-diffusion-4-curated-preview',
    'NovelAI Diffusion V4 C1CCBA86': 'nai-diffusion-4-curated-preview',
    'NovelAI Diffusion V4 770A9E12': 'nai-diffusion-4-curated-preview',
  },
  modelCapabilities: DEFAULT_NAI_MODEL_CAPABILITIES,
};

const NAI_WEBAPP_SOURCE = 'https://novelai.net/image';
const NAI_RUNTIME_SYNC_FILE = join(process.cwd(), 'local-data', 'novelai-webapp-sync.json');
const NAI_RUNTIME_SYNC_INTERVAL = 24 * 60 * 60 * 1000;
const NAI_RUNTIME_RETRY_INTERVAL = 5 * 60 * 1000;
const NAI_RUNTIME_REQUEST_RETRY_DELAYS_MS = [250, 1000];
const NAI_RUNTIME_REQUEST_TIMEOUT_MS = 30_000;
/** 已有近期完整快照时让启动带宽优先服务页面；待核对规则立即后台同步。 */
const NAI_RUNTIME_SYNC_STARTUP_DELAY_MS = 30_000;
let naiRuntimeState = { ...DEFAULT_NAI_RUNTIME, syncedAt: 0, health: { ok: false, reason: 'pending' } };
let naiRuntimeSyncPromise = null;
let naiRuntimeSyncInitialized = false;
let naiRuntimeSyncTimer = null;

export const getNaiRuntime = () => naiRuntimeState;

/** 仅供测试与内部覆盖，生产路径通过 syncNaiRuntime 写入。 */
export const applyNaiRuntimeOverride = partial => {
  naiRuntimeState = { ...naiRuntimeState, ...partial };
};

export const extractNaiImagesPerPercent = text => {
  const accept = value => Number.isFinite(value) && value > 0 && value < 1000;
  // 具名导出：早期 Turbopack 会保留 usageImagesForPercent，恢复速率与张数函数的排列不固定。
  const exported = text.match(/"usageImagesForPercent",0,function\((\w+)\)\{return Math\.round\((\d+(?:\.\d+)?)\*\1\)\}/);
  if (exported) return accept(Number(exported[2])) ? Number(exported[2]) : null;
  // 现版把导出名压成单个字母（如 "z",0,function(e){...}），改按同组用法语义定位：
  // 「每百分比张数」与「已耗尽/低于 5%」判定、timeUntilNextPercent 换算写在同一导出表里。
  for (const match of text.matchAll(/Math\.round\((\d+(?:\.\d+)?)\*(\w+)\)/g)) {
    const scope = text.slice(match.index, match.index + 600);
    if (!new RegExp(`${match[2]}\\.isNegative`).test(scope)) continue;
    if (!/\.percent<5/.test(scope) || !/timeUntilNextPercent/.test(scope)) continue;
    const value = Number(match[1]);
    if (accept(value)) return value;
  }
  // 兜底：系数函数紧跟 timeUntilNextPercent 的恢复速率函数之后，只在锚点后的小窗口
  // 内查找，避免误匹配其他模块里同样形如 Math.round(N*var) 的代码。
  const pattern = /Math\.round\((\d+(?:\.\d+)?)\*\w+\)\}/;
  for (const anchor of text.matchAll(/timeUntilNextPercent/g)) {
    const m = pattern.exec(text.slice(anchor.index, anchor.index + 400));
    const value = m ? Number(m[1]) : NaN;
    if (accept(value)) return value;
  }
  return null;
};

export const extractNaiCostCoefficients = text => {
  const m = text.match(/Math\.ceil\((\d+(?:\.\d+)?e-?\d+)\*\w+\+(\d+(?:\.\d+)?e-?\d+)\*\w+\*\w+(?:\*\w+)?\)/);
  if (!m) return null;
  const costCoefficientArea = Number(m[1]);
  const costCoefficientSteps = Number(m[2]);
  return costCoefficientArea > 0 && costCoefficientSteps > 0 ? { costCoefficientArea, costCoefficientSteps } : null;
};

export const extractNaiFreeTierLimits = text => {
  const m = text.match(/function \w+\(\w+\)\{return[^{};]*\w+\.width\*\w+\.height<=(\d+)&&[^{};]*\w+\.steps<=(\d+)[^{};]*\}/);
  if (!m) return null;
  return { freeMaxArea: Number(m[1]), freeMaxSteps: Number(m[2]) };
};

// 费用界面拷贝实际参数后叠加参考附加费。免费判定也用于自动重试，不能只看判定函数。
// 第二参数既可能是归一化后的会话、也可能是惰性订阅转换的调用结果，按「变量或一次调用」接受；
// 现版先存基础价再判负值（y<0?y:y+f），避免超限错误码（如 -3）被附加费加回正数。
export const extractNaiPriceCalculator = text => text.match(/async\([^)]*\)=>\{let ([\w$]+)=\{\.\.\.([\w$]+)\};[\s\S]{0,4000}?(?:[\w$]+\(\{price:\(0,[\w$]+\.[\w$]+\)\(\1,(?:\(0,[\w$]+\.[\w$]+\)\([\w$]+\)|[\w$]+),[\w$]+\)\+([\w$]+),additionalPrice:\3\}\)|(?:[,;]|(?:let|const|var) )([\w$]+)=\(0,[\w$]+\.[\w$]+\)\(\1,(?:\(0,[\w$]+\.[\w$]+\)\([\w$]+\)|[\w$]+),[\w$]+\);[\w$]+\(\{price:(?:\4<0|0>\4)\?\4:\4\+([\w$]+),additionalPrice:\5\}\))\}/)?.[0] || null;

// 新版将会话转换为扁平计价订阅，字段含义变化时仍要求人工核对。
export const extractNaiPricingSubscription = text => {
  const name = text.match(/"pricingSubscription",\(\)=>(\w+)/)?.[1];
  return name ? text.match(new RegExp(`function ${name}\\((\\w+)\\)\\{return\\{tier:\\1\\.subscription\\.tier,active:(\\w+)\\(\\1\\.subscription\\),usageNegative:\\1\\.subscription\\.usage\\?\\.isNegative\\?\\?!1\\}\\}`)) : null;
};

export const extractNaiCostCalculator = text => {
  const formula = text.match(/Math\.ceil\(\d+(?:\.\d+)?e-?\d+\*\w+\+\d+(?:\.\d+)?e-?\d+\*\w+\*\w+(?:\*\w+)?\)/);
  if (!formula) return null;
  const declaration = [...text.slice(0, formula.index).matchAll(/(?:let \w+=|"[^"]{0,48}",0,)function\(\w+,\w+,\w+\)\{/g)].at(-1);
  if (!declaration) return null;
  const start = declaration.index + declaration[0].indexOf('function');
  const end = findBalancedEnd(text, text.indexOf('{', start), '{', '}');
  const calculator = end < 0 ? '' : text.slice(start, end + 1);
  return /return (\w+)(?:>(?:\w+\.\w+|\d+)\?-3:\1)?\*\w+\}$/.test(calculator) ? calculator : null;
};

export const extractNaiVibeCostCalculator = text => {
  const named = text.match(/"vtAdditionalPrice",0,(function\((\w+)\)\{return (\d+)\*Math\.max\(0,\2-(\d+)\)\})/);
  if (named) return named;
  // 导出名被压成单个字母后按函数体形状认领；全局唯一才采用，避免误取同形状的其他算式。
  const candidates = [...text.matchAll(/"[\w$]+",0,(function\((\w+)\)\{return (\d+)\*Math\.max\(0,\2-(\d+)\)\})/g)];
  return candidates.length === 1 ? candidates[0] : null;
};

export const extractNaiPriceCallback = (text, name) => text.match(new RegExp(`function ${name}\\((\\w+)\\)\\{return \\1\\.enabled\\}|function ${name}\\((\\w+),(\\w+)\\)\\{return \\2\\+\\3\\}|function ${name}\\((\\w+)\\)\\{let\\{price:(\\w+)\\}=\\4;return \\5\\}`))?.[0] || null;

/** 只解析已识别的核心计费数值与纯算式，不强绑定官方前端回调外壳；未知核心公式会回退上次快照。 */
export const extractNaiBillingRules = text => {
  const free = text.match(/function \w+\((\w+)\)\{return([^{};]+\.width\*\w+\.height<=\d+[^{};]+\.steps<=\d+)\}/);
  if (!free) return null;
  const variable = free[1];
  const clauses = free[2].split('&&');
  if (!clauses.every(clause => new RegExp(`^(?:!${variable}\\.(?:characterRef|image|mask)|${variable}\\.width\\*${variable}\\.height<=\\d+|${variable}\\.steps<=\\d+)$`).test(clause))) return null;
  // 条件因子可能写成连续判断（如 smea&&smeaDyn?1.4:smea?1.2:1），不再保证单个变量；
  // 新版把整段算式包进三元（如 h?...:Math.ceil(...)），ceil 后可能跟着额外的右括号。
  const formula = text.match(/Math\.ceil\((\d+(?:\.\d+)?e-?\d+)\*\w+\+(\d+(?:\.\d+)?e-?\d+)\*\w+\*\w+(?:\*(\w+))?\)\)?\*\([^()?]{0,48}\?([\d.]+):[^()?]{0,48}\?([\d.]+):1\)/);
  if (!formula) return null;
  const calculator = extractNaiCostCalculator(text);
  if (!calculator || /\w+\+=/.test(calculator) || [...calculator.matchAll(/\w+-=/g)].length !== 1) return null;
  const minimum = calculator.match(/Math\.max\(Math\.ceil\(\w+\*\w+\),(\d+)\)/);
  const vibe = text.match(/(?:let |var |,)(\w+)=(\d+);function \w+\((\w+)\)\{return Math\.max\(0,\3-(\d+)\)\*\1\}/);
  const exportedVibe = extractNaiVibeCostCalculator(text);
  // 费用回调外壳（React hook / 负值保护 / Promise.all 写法）常随打包器或 UI 小修变动，
  // 不再将其作为硬性前提；仅在匹配到外壳且显式出现 characterRef 限制或损坏订阅归一化时拦截。
  const priceCalculator = extractNaiPriceCalculator(text);
  if (priceCalculator && /\bcharacterRef\b/.test(priceCalculator)) return null;
  const normalizedSubscription = Boolean(priceCalculator && /\(0,\w+\.pricingSubscription\)\(\w+\)/.test(priceCalculator));
  if (normalizedSubscription && !extractNaiPricingSubscription(text)) return null;
  const subscription = calculator.match(/^function\(\w+,(\w+),\w+\)/)[1];
  // 参数名随压缩变化，两种形态都按捕获到的会话变量名匹配，不再假定它叫 subscription。
  // 归一化后会话是扁平的 `t.tier`；未归一化时是 `t.subscription.tier` 加一次判定调用。
  const flatFree = new RegExp(`\\b${subscription}\\.tier>=3&&${subscription}\\.active&&!\\w+&&!\\w+&&\\(\\w+-=(\\d+)\\)`).exec(calculator);
  const nestedFree = new RegExp(`\\b${subscription}\\.subscription\\.tier>=3&&\\(0,[\\w$]+\\.[\\w$]+\\)\\(${subscription}\\.subscription\\)&&!\\w+&&!\\w+&&\\(\\w+-=(\\d+)\\)`).exec(calculator);
  if (priceCalculator && (flatFree || nestedFree) && /"pricingSubscription",\(\)=>/.test(text) && !normalizedSubscription) return null;
  const freeSamples = flatFree || nestedFree;

  const reference = (priceCalculator || text).match(/characterReferences&&([\w$]+)\.length>0[^;]{0,160}\([\w$]+\+=([\d.]+)\*\1\.length\*[\w$]+\.n_samples\)/);
  const encoding = text.match(/async getPrice\([^)]*\)\{[^{}]{0,200}[\s\S]{0,500}?getEncoding\([^)]*\)\?\{exists:!0,price:0\}:\{exists:!1,price:(\d+)\}/);
  if (!minimum || !freeSamples || (!vibe && !exportedVibe) || !reference || !encoding) return null;
  const modelMultipliers = {};
  const multipliers = [...calculator.matchAll(/\(0,\w+\.\w+\)\(\w+\)===\w+\.\w+\.(v\d+)&&\(\w+\*=([\d.]+)\)/g)];
  // 倍率不再是已识别的常数算式时，不把缺项误读为倍率 1。
  if ([...calculator.matchAll(/\w+\*=/g)].length !== multipliers.length
    || [...calculator.matchAll(/===\w+\.\w+\.v\d+&&/g)].length !== multipliers.length) return null;
  for (const match of multipliers) {
    modelMultipliers[match[1]] = Number(match[2]);
  }
  const modelStepMultipliers = {};
  if (formula[3]) {
    // 新模型的系数只作用于步数项，必须在第一次 ceil 前应用，不能并入整体系数。
    const declaration = calculator.match(/let (\w+)=arguments\.length>5&&void 0!==arguments\[5\]\?arguments\[5\]:1[,;](?:let )?\w+=\w+\*\w+;return /);
    const adjustment = calculator.match(/\}\(\w+,\w+,\w+,\w+,\w+&&\w+,function\((\w+)\)\{switch\(\1\)\{([^{}]+)default:return 1\}\}\((\w+)\)\)/);
    if (declaration?.[1] !== formula[3] || !adjustment
      || adjustment[3] !== calculator.match(/^function\(\w+,\w+,(\w+)\)/)?.[1]
      || !calculator.includes(declaration[0] + formula[0]) || !calculator.includes(formula[0] + adjustment[0])) return null;
    const branches = [...adjustment[2].matchAll(/((?:case [\w.]+:)+)return 1\/([\d.]+);/g)];
    if (!branches.length || branches.map(branch => branch[0]).join('') !== adjustment[2]) return null;
    for (const branch of branches) {
      for (const match of branch[1].matchAll(/case ([\w.]+):/g)) {
        const model = officialModelEnumToId(match[1]);
        if (!model || Object.hasOwn(modelStepMultipliers, model)) return null;
        modelStepMultipliers[model] = 1 / Number(branch[2]);
      }
    }
  }
  // medium 改成专用算式：面积项与等效步数项一起除以固定因子，旧版只对步数项打折。
  // 形如 `h?(A*i+B*i*23)/1.75:Math.ceil(A*i+B*i*steps)`，h 是 medium 的模型判定。
  const mediumCostRules = {};
  const mediumBranch = text.match(/(\w+)\?\((\d+(?:\.\d+)?e-?\d+)\*(\w+)\+(\d+(?:\.\d+)?e-?\d+)\*\3\*(\d+)\)\/([\d.]+):Math\.ceil\(/);
  if (mediumBranch) {
    const enums = text.match(new RegExp(`\\b${mediumBranch[1]}=\\([^)]*\\)===([\\w$.]+)\\|\\|\\w+===([\\w$.]+)`));
    for (const name of [enums?.[1], enums?.[2]]) {
      const model = officialModelEnumToId(name);
      if (!model) continue;
      mediumCostRules[model] = { steps: Number(mediumBranch[5]), divisor: Number(mediumBranch[6]) };
    }
    if (!Object.keys(mediumCostRules).length) return null;
  }
  const rules = {
    minimumCost: Number(minimum[1]), freeSamples: Number(freeSamples[1]),
    freeImageToImage: !clauses.includes(`!${variable}.image`),
    freeInpainting: !clauses.includes(`!${variable}.mask`),
    freeWithCharacterReference: true,
    modelMultipliers,
    modelStepMultipliers,
    mediumCostRules,
    smeaMultiplier: Number(formula[5]), smeaDynamicMultiplier: Number(formula[4]),
    freeVibeCount: Number(exportedVibe ? exportedVibe[4] : vibe[4]), extraVibeCost: Number(exportedVibe ? exportedVibe[3] : vibe[2]),
    characterReferenceCost: Number(reference[2]), vibeEncodingCost: Number(encoding[1]),
  };
  return isNaiBillingRules(rules) ? rules : null;
};

/**
 * 官方模型能力按 switch-case 的返回对象归组，新变体可继承已识别模型。
 */
export const extractNaiModelCapabilities = text => {
  const models = [];
  const usageLimitedModels = [];
  const streamedModels = [];
  const modelCapabilities = {};
  const readBoolean = (source, key, fallback = false) => {
    const match = source.match(new RegExp(`${key}:(!0|!1)`));
    return match ? match[1] === '!0' : fallback;
  };
  const readNumber = (source, key, fallback = 0) => {
    const match = source.match(new RegExp(`${key}:(\\d+)`));
    return match ? Number(match[1]) : fallback;
  };
  const addGroup = (cases, source, base = {}, limited = false) => {
    const fixed = source.match(/fixedSettings:\{steps:(\d+),sampler:"([^"]+)",ucPresetId:"([^"]+)"\}/);
    if (source.includes('fixedSettings:') && (!fixed || Number(fixed[1]) < 1 || Number(fixed[1]) > 50)) return;
    const streamed = readBoolean(source, 'streamedResponses', base.supportsStreamedResponses);
    for (const match of cases.matchAll(/case"(nai-diffusion-[^"]+)":/g)) {
      const label = match[1];
      if (!models.includes(label)) models.push(label);
      if (readBoolean(source, 'opusUsageLimit', limited) && !usageLimitedModels.includes(label)) usageLimitedModels.push(label);
      if (streamed && !streamedModels.includes(label)) streamedModels.push(label);
      modelCapabilities[label] = {
        ...(fixed ? { fixedSettings: { steps: Number(fixed[1]), sampler: fixed[2], ucPresetId: fixed[3] } } : {}),
        supportsVibes: readBoolean(source, 'vibetransfer', base.supportsVibes),
        supportsCharacterReferences: readBoolean(source, 'characterReferences', base.supportsCharacterReferences),
        supportsCharacterReferenceInpainting: readBoolean(source, 'charRefInpainting', base.supportsCharacterReferenceInpainting),
        supportsOutfitReferences: readBoolean(source, 'outfitReferences', base.supportsOutfitReferences),
        supportsCharacterReferenceFidelity: readBoolean(source, 'characterReferenceFidelity', base.supportsCharacterReferenceFidelity),
        characterReferenceStrengthMax: readNumber(source, 'characterReferenceStrengthMax', base.characterReferenceStrengthMax || 1),
        resizeCharacterReferences: readBoolean(source, 'resizeCharacterReferences', base.resizeCharacterReferences),
        bucketCharacterReferences: readBoolean(source, 'bucketCharacterReferences', base.bucketCharacterReferences),
        supportsStreamedResponses: streamed,
        supportsTransparentBackground: readBoolean(source, 'transparency', base.supportsTransparentBackground),
        maxCharacters: readNumber(source, 'maxCharacters', base.maxCharacters),
        freeformCharacterPosition: readBoolean(source, 'freeformCharacterPosition', base.freeformCharacterPosition),
        qualityPresets: [],
        ucPresets: [],
      };
    }
  };
  for (const group of text.matchAll(/((?:case"[^"]+":)+)(?:return)?\{([^{}]*opusUsageLimit:![01][^{}]*)\}/g)) {
    addGroup(group[1], group[2]);
  }
  for (const group of text.matchAll(/((?:case"[^"]+":)+)return\{\.\.\.\w+\("(nai-diffusion-[^"]+)"\),([^{}]*(?:fixedSettings:\{[^{}]*\})?)\}/g)) {
    const base = modelCapabilities[group[2]];
    if (base) addGroup(group[1], group[3], base, usageLimitedModels.includes(group[2]));
  }
  return { models, usageLimitedModels, streamedModels, modelCapabilities };
};

const officialModelEnumToId = value => {
  const raw = String(value || '').replace(/^.*\./, '');
  const inpainting = /Inpainting$/i.test(raw);
  const base = inpainting ? raw.slice(0, -'Inpainting'.length) : raw;
  const match = base.match(/^naiDiffusionv?(\d+)(?:_(\d+))?(Full|Curated)(Preview|Medium)?$/i);
  if (!match) return null;
  return `nai-diffusion-${match[1]}${match[2] ? `-${match[2]}` : ''}-${match[3].toLowerCase()}${match[4] ? `-${match[4].toLowerCase()}` : ''}${inpainting ? '-inpainting' : ''}`;
};

const findBalancedEnd = (text, start, open = '[', close = ']') => {
  let depth = 0;
  let quote = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') quote = false;
      continue;
    }
    if (character === '"') { quote = true; continue; }
    if (character === open) depth += 1;
    else if (character === close) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
};

const parsePromptPresetObjects = body => {
  const presets = [];
  let index = 0;
  while (index < body.length) {
    const start = body.indexOf('{', index);
    if (start < 0) break;
    const end = findBalancedEnd(body, start, '{', '}');
    if (end < 0) break;
    const object = body.slice(start, end + 1);
    const id = object.match(/id:"([^"]+)"/)?.[1];
    const name = object.match(/name:"([^"]+)"/)?.[1];
    if (id && name) {
      const preset = { id, name };
      for (const key of ['category', 'prefix', 'suffix']) {
        const value = object.match(new RegExp(`${key}:"([^\"]*)"`))?.[1];
        if (value !== undefined) preset[key] = value;
      }
      presets.push(preset);
    }
    index = end + 1;
  }
  return presets;
};

/** 从官方压缩 bundle 提取模型对应的质量预设和 Undesired Content 预设。 */
export const extractNaiPromptPresets = text => {
  const qualityPresets = {};
  const ucPresets = {};
  const matcher = /((?:case\s+[\w$.]+:)+)return\[/g;
  for (const match of text.matchAll(matcher)) {
    const arrayStart = match.index + match[0].lastIndexOf('[');
    const arrayEnd = findBalancedEnd(text, arrayStart);
    if (arrayEnd < 0) continue;
    const presets = parsePromptPresetObjects(text.slice(arrayStart + 1, arrayEnd));
    if (!presets.length) continue;
    const target = presets.some(item => item.category) ? ucPresets : presets.some(item => item.id === 'standard') ? qualityPresets : null;
    if (!target) continue;
    const models = [...match[1].matchAll(/case\s+([\w$.]+):/g)]
      .map(item => officialModelEnumToId(item[1]))
      .filter(Boolean);
    for (const model of models) target[model] = presets.map(item => ({ ...item }));
  }
  return { qualityPresets, ucPresets };
};

/**
 * 官方图片导入器以 Source（模型展示名 + 哈希）switch-case 还原 API 模型。
 * 这里只提取明确列出的哈希分支；每代未知哈希的默认分支由前端保守处理。
 */
export const extractNaiMetadataModelMappings = text => {
  const mappings = {};
  const groups = text.matchAll(/((?:case\s*"NovelAI Diffusion [^"]+"\s*:)+)\s*return\s+[\w$]+\.(?:(?:oM|ImageGenerationModels)\.)?([\w$]+)/g);
  for (const group of groups) {
    const model = officialModelEnumToId(group[2]);
    if (!model) continue;
    for (const source of group[1].matchAll(/case\s*"([^"]+)"\s*:/g)) {
      mappings[source[1]] = model;
    }
  }
  return mappings;
};

/** 官方部署查询参数属于 bundle 地址，不能在发现路径时丢弃。 */
export const extractNaiRuntimeChunkPaths = html => [...new Set([...html.matchAll(/"(\/_next\/static\/chunks\/[\w./-]+\.js(?:\?[^"<>]*)?)"/g)]
  .map(match => match[1].replaceAll('&amp;', '&'))
  .filter(path => !path.split('?')[0].split('/').some(segment => segment === '.' || segment === '..')))];

/** 带短暂退避的官方 bundle 文本请求；单个 chunk 抖动时不应直接污染整次同步。 */
export const fetchNaiRuntimeText = async (url, requestRemote = fetch, retryDelays = NAI_RUNTIME_REQUEST_RETRY_DELAYS_MS) => {
  let lastError = null;
  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      const response = await requestRemote(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(NAI_RUNTIME_REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < retryDelays.length) await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]));
    }
  }
  throw lastError || new Error('官方 bundle 请求失败');
};

/**
 * 对官方 bundle 文本执行全部提取并生成健康记录：
 * - 成功提取的项直接覆盖到 baseRuntime（默认最近快照），未命中的项平滑沿用上次值；
 * - health.missed 仍如实记录缺项，供 live-sync 与详情提示查看。
 */
export const computeNaiRuntimeSync = (text, baseRuntime = DEFAULT_NAI_RUNTIME) => {
  const next = { ...DEFAULT_NAI_RUNTIME, ...baseRuntime };
  const health = { ok: true, extracted: [], missed: [] };
  const imagesPerPercent = extractNaiImagesPerPercent(text);
  if (imagesPerPercent) {
    next.imagesPerPercent = imagesPerPercent;
    health.extracted.push('imagesPerPercent');
  } else health.missed.push('imagesPerPercent');
  const coefficients = extractNaiCostCoefficients(text);
  if (coefficients) {
    Object.assign(next, coefficients);
    health.extracted.push('costCoefficients');
  } else health.missed.push('costCoefficients');
  const freeTier = extractNaiFreeTierLimits(text);
  if (freeTier) {
    Object.assign(next, freeTier);
    health.extracted.push('freeTier');
  } else health.missed.push('freeTier');
  const billing = extractNaiBillingRules(text);
  if (billing) {
    next.billing = billing;
    health.extracted.push('billing', 'billing.priceCalculator');
  } else health.missed.push('billing');
  const capabilities = extractNaiModelCapabilities(text);
  if (capabilities.models.length && capabilities.usageLimitedModels.every(id => capabilities.models.includes(id))) {
    next.models = capabilities.models;
    next.usageLimitedModels = capabilities.usageLimitedModels;
    health.extracted.push('models');
  } else health.missed.push('models');
  if (capabilities.streamedModels.length && capabilities.streamedModels.every(id => capabilities.models.includes(id))) {
    next.streamedModels = capabilities.streamedModels;
    health.extracted.push('streamedModels');
  } else health.missed.push('streamedModels');
  if (Object.keys(capabilities.modelCapabilities).length && capabilities.models.every(id => capabilities.modelCapabilities[id])
    && Object.keys(billing?.modelStepMultipliers || {}).every(id => capabilities.modelCapabilities[id])) {
    next.modelCapabilities = { ...DEFAULT_NAI_RUNTIME.modelCapabilities, ...capabilities.modelCapabilities };
    health.extracted.push('modelCapabilities');
  } else health.missed.push('modelCapabilities');
  const promptPresets = extractNaiPromptPresets(text);
  const presetModels = new Set([...Object.keys(promptPresets.qualityPresets), ...Object.keys(promptPresets.ucPresets)]);
  const projectModelIds = capabilities.models.filter(id => /^nai-diffusion-\d+(?:-\d+)?-(?:full|curated)(?:-preview)?(?:-inpainting)?$/.test(id));
  if (presetModels.size && projectModelIds.length && projectModelIds.every(id => presetModels.has(id))) {
    next.modelCapabilities = Object.fromEntries(Object.entries(next.modelCapabilities).map(([id, capability]) => [id, {
      ...capability,
      ...(promptPresets.qualityPresets[id] ? { qualityPresets: promptPresets.qualityPresets[id] } : {}),
      ...(promptPresets.ucPresets[id] ? { ucPresets: promptPresets.ucPresets[id] } : {}),
    }]));
    health.extracted.push('promptPresets');
  } else health.missed.push('promptPresets');
  const metadataModelMappings = extractNaiMetadataModelMappings(text);
  if (Object.keys(metadataModelMappings).length) {
    next.metadataModelMappings = metadataModelMappings;
    health.extracted.push('metadataModels');
  } else health.missed.push('metadataModels');
  // 任何缺项都不能把部分规则标记为健康或替换最近完整快照。
  health.ok = health.missed.length === 0;
  return { runtime: next, health };
};

const persistNaiRuntimeState = async () => {
  try {
    await mkdir(dirname(NAI_RUNTIME_SYNC_FILE), { recursive: true });
    await writeFile(NAI_RUNTIME_SYNC_FILE, JSON.stringify({
      syncedAt: naiRuntimeState.syncedAt,
      runtime: {
        imagesPerPercent: naiRuntimeState.imagesPerPercent,
        costCoefficientArea: naiRuntimeState.costCoefficientArea,
        costCoefficientSteps: naiRuntimeState.costCoefficientSteps,
        freeMaxArea: naiRuntimeState.freeMaxArea,
        freeMaxSteps: naiRuntimeState.freeMaxSteps,
        billing: naiRuntimeState.billing,
        models: naiRuntimeState.models,
        usageLimitedModels: naiRuntimeState.usageLimitedModels,
        streamedModels: naiRuntimeState.streamedModels,
        metadataModelMappings: naiRuntimeState.metadataModelMappings,
        modelCapabilities: naiRuntimeState.modelCapabilities,
      },
      health: naiRuntimeState.health,
    }, null, 2), 'utf8');
  } catch {
    // 持久化失败只影响下次启动的初值，同步结果仍在本进程内生效。
  }
};

// 同步失败只改写进程内 health（供详情查看），不落盘：
// 磁盘记录始终是最近一次完整成功，避免网络抖动或局部改版覆盖完整快照。
let lastRuntimeSyncNoticeKey = '';
const emitRuntimeSyncNoticeOnce = (key, title, details) => {
  if (key && key === lastRuntimeSyncNoticeKey) return;
  lastRuntimeSyncNoticeKey = key;
  alertNaiRuntimeFailure(title, details);
};
/**
 * 同步未完整命中时输出简洁单行提示，不刷红框、不干扰启动，保留排查入口。
 */
export const alertNaiRuntimeFailure = (title, details = []) => {
  const parts = [title, ...details.filter(Boolean), '服务不受影响，仍在正常启动；同步会自动重试。'];
  console.warn(parts.join(' · '));
};
const runNaiRuntimeSync = async (requestRemote = fetch) => {
  let html;
  try {
    html = await fetchNaiRuntimeText(NAI_WEBAPP_SOURCE, requestRemote);
  } catch (error) {
    naiRuntimeState = {
      ...naiRuntimeState,
      health: { ok: false, reason: 'fetch', error: error.message || String(error), attemptedAt: Date.now() },
    };
    emitRuntimeSyncNoticeOnce('fetch', '[NAI 常量同步] 暂未连上官方页面，继续沿用上次快照', [
      `原因：${error.message || error}`,
      '排查：npm run test:live-sync',
    ]);
    return false;
  }
  const paths = extractNaiRuntimeChunkPaths(html);
  if (!paths.length) {
    naiRuntimeState = {
      ...naiRuntimeState,
      health: { ok: false, reason: 'page', error: 'official page exposes no chunks', attemptedAt: Date.now() },
    };
    emitRuntimeSyncNoticeOnce('page', '[NAI 常量同步] 官方页面未暴露 JS 包，继续沿用上次快照', [
      '排查：npm run test:live-sync',
    ]);
    return false;
  }
  const failedChunks = [];
  const chunks = await Promise.all(paths.map(async path => {
    try {
      return await fetchNaiRuntimeText(`https://novelai.net${path}`, requestRemote);
    } catch (error) {
      // 单个 chunk 抖动仍按空串继续，但必须记住它没下载成功：
      // 否则网络中断会被 computeNaiRuntimeSync 当成「官方改版」误报。
      failedChunks.push(error?.message || String(error));
      return '';
    }
  }));
  const { runtime, health } = computeNaiRuntimeSync(chunks.join('\n'), naiRuntimeState);
  if (health.missed.length) {
    // 网络未下载完时保留原快照；部分成功时在进程内先合并已提取项，未命中项沿用上次完整快照，不覆写磁盘完整记录。
    if (failedChunks.length) {
      naiRuntimeState = {
        ...naiRuntimeState,
        health: { ...health, ok: false, reason: 'chunk', error: `${failedChunks.length}/${paths.length} 个官方 JS 包下载失败`, attemptedAt: Date.now() },
      };
      emitRuntimeSyncNoticeOnce('chunk', `[NAI 常量同步] ${failedChunks.length}/${paths.length} 个官方 JS 包下载失败，继续沿用上次快照`, [
        '排查：npm run test:live-sync',
      ]);
      return false;
    }
    naiRuntimeState = {
      ...(health.extracted.length ? runtime : naiRuntimeState),
      syncedAt: naiRuntimeState.syncedAt,
      health: { ...health, ok: false, reason: 'partial', attemptedAt: Date.now() },
    };
    emitRuntimeSyncNoticeOnce(`partial:${health.missed.join(',')}`, `[NAI 常量同步] 部分项沿用上次快照（${health.missed.join(', ')}）`, [
      '排查：npm run test:live-sync',
    ]);
    return false;
  }
  lastRuntimeSyncNoticeKey = '';
  naiRuntimeState = { ...runtime, syncedAt: Date.now(), health };
  await persistNaiRuntimeState();
  return true;
};

export const syncNaiRuntime = (requestRemote = fetch) => {
  if (naiRuntimeSyncPromise) return naiRuntimeSyncPromise;
  naiRuntimeSyncPromise = runNaiRuntimeSync(requestRemote).finally(() => {
    naiRuntimeSyncPromise = null;
  });
  return naiRuntimeSyncPromise;
};

const scheduleNaiRuntimeSync = (delay, requestRemote = fetch) => {
  if (naiRuntimeSyncTimer !== null) clearTimeout(naiRuntimeSyncTimer);
  naiRuntimeSyncTimer = setTimeout(async () => {
    naiRuntimeSyncTimer = null;
    let succeeded = false;
    try {
      succeeded = await syncNaiRuntime(requestRemote);
    } catch (error) {
      alertNaiRuntimeFailure('⚠ NovelAI 官方常量同步任务异常', [
        `原因：${error.message || error}`,
        '排查：npm run test:live-sync',
      ]);
    }
    scheduleNaiRuntimeSync(succeeded ? NAI_RUNTIME_SYNC_INTERVAL : NAI_RUNTIME_RETRY_INTERVAL, requestRemote);
  }, delay);
  if (typeof naiRuntimeSyncTimer.unref === 'function') naiRuntimeSyncTimer.unref();
};

export const initNaiRuntimeSync = async (requestRemote = fetch) => {
  if (naiRuntimeSyncInitialized) return;
  naiRuntimeSyncInitialized = true;
  try {
    const saved = JSON.parse(await readFile(NAI_RUNTIME_SYNC_FILE, 'utf8'));
    if (saved?.runtime) {
      // 旧版本把重试用的 characterRef 判定误当成费用输入，必须重新核对实际费用调用。
      const validBilling = isNaiBillingRules(saved.runtime.billing)
        && (saved.runtime.billing.freeWithCharacterReference !== false || saved.health?.extracted?.includes('billing.priceCalculator'));
      // 历史失败记录只可能由旧版本写入（新版本失败不落盘），加载时降级为 pending，
      // 由启动后的延迟同步刷新为真实结果，避免跨重启残留红色同步警告。
      let health;
      if (!validBilling) {
        health = { ok: false, reason: 'pending', missed: ['billing'] };
      } else if (!saved.health) {
        health = { ok: true, extracted: [], missed: [] };
      } else if (saved.health.missed?.length) {
        health = { ...saved.health, ok: false, reason: 'partial' };
      } else if (saved.health.ok === false) {
        health = { ...saved.health, reason: 'pending' };
      } else {
        health = saved.health;
      }
      naiRuntimeState = {
        ...DEFAULT_NAI_RUNTIME,
        ...saved.runtime,
        modelCapabilities: saved.runtime.modelCapabilities && typeof saved.runtime.modelCapabilities === 'object'
          ? {
            ...DEFAULT_NAI_MODEL_CAPABILITIES,
            ...Object.fromEntries(Object.entries(saved.runtime.modelCapabilities).map(([id, cap]) => [
              id,
              DEFAULT_NAI_MODEL_CAPABILITIES[id] ? { ...DEFAULT_NAI_MODEL_CAPABILITIES[id], ...cap } : cap,
            ])),
          }
          : DEFAULT_NAI_MODEL_CAPABILITIES,
        billing: validBilling ? saved.runtime.billing : DEFAULT_NAI_BILLING,
        syncedAt: Number(saved.syncedAt) || 0,
        health,
      };
    }
  } catch {
    // 无历史同步时直接使用内置默认值。
  }
  const hasRecentSnapshot = naiRuntimeState.health?.ok && !naiRuntimeState.health.missed?.length
    && naiRuntimeState.syncedAt > 0 && Date.now() - naiRuntimeState.syncedAt <= 2 * NAI_RUNTIME_SYNC_INTERVAL;
  if (!hasRecentSnapshot) naiRuntimeState = { ...naiRuntimeState, health: { ...naiRuntimeState.health, ok: false, reason: 'pending' } };
  // 首次／旧规则／过期快照不能额外等 30 秒；仍不阻塞网关和 Key 就绪。
  scheduleNaiRuntimeSync(hasRecentSnapshot ? NAI_RUNTIME_SYNC_STARTUP_DELAY_MS : 0, requestRemote);
};

export const generateWithCacheRetry = async (
  payload,
  authorization,
  { vibeEncodings = [], vibeCacheKeysSentWithData = new Set(), preciseImages = null, preciseCacheKeysSentWithData = new Set(), baseImageOriginals = null } = {},
  requestGeneration = fetchNovelAiGeneration,
) => {
  let response = await requestGeneration(payload, authorization);
  if (response.status === 400) {
    const parsed = await parseInvalidVibeCacheKeys(response);
    if (parsed?.invalidKeys?.size) {
      // 底图的键由内容哈希得到，同样参与失效判定。
      const baseImageKeys = BASE_IMAGE_CACHE_FIELDS
        .map(({ field }) => baseImageOriginals?.[field]).filter(Boolean).map(getVibeCacheSecretKey);
      const knownKeys = new Set([
        ...vibeEncodings.map(getVibeCacheSecretKey),
        ...(preciseImages || []).map(getVibeCacheSecretKey),
        ...baseImageKeys,
      ]);
      const invalidKeys = new Set([...parsed.invalidKeys].filter(key => knownKeys.has(key)));
      if (invalidKeys.size) {
        for (const key of invalidKeys) {
          confirmedNovelAiVibeCacheKeys.delete(key);
          confirmedNovelAiPreciseReferenceKeys.delete(key);
          confirmedNovelAiBaseImageKeys.delete(key);
        }
        if (vibeEncodings.length) {
          payload.parameters.reference_image_multiple_cached = buildCachedVibeReferences(
            vibeEncodings, new Set([...vibeCacheKeysSentWithData, ...invalidKeys]),
          );
        }
        // 服务端缓存失效时这一次补上原图数据；被拒的键已从确认集移除，下次重新上传。
        if (preciseImages?.length) {
          payload.parameters.director_reference_images_cached = buildCachedPreciseReferences(
            preciseImages, new Set([...preciseCacheKeysSentWithData, ...invalidKeys]),
          );
        }
        // 底图与蒙版省掉的原图在这里补回来，重试仍用同一张图。
        if (baseImageOriginals) {
          for (const { field, keyField } of BASE_IMAGE_CACHE_FIELDS) {
            const cacheSecretKey = payload.parameters?.[keyField];
            if (cacheSecretKey && !payload.parameters[field] && baseImageOriginals[field]) {
              payload.parameters[field] = baseImageOriginals[field];
            }
          }
        }
        response = await requestGeneration(payload, authorization);
      } else {
        return new Response(parsed.text, { status: 400, headers: response.headers });
      }
    } else if (parsed) {
      return new Response(parsed.text, { status: 400, headers: response.headers });
    }
  }
  if (response.ok) {
    for (const key of vibeCacheKeysSentWithData) confirmedNovelAiVibeCacheKeys.add(key);
    for (const item of payload.parameters?.reference_image_multiple_cached || []) {
      if (item.data) confirmedNovelAiVibeCacheKeys.add(item.cache_secret_key);
    }
    for (const item of payload.parameters?.director_reference_images_cached || []) {
      if (item.data) confirmedNovelAiPreciseReferenceKeys.add(item.cache_secret_key);
    }
    // 官方确认收下原图后才允许下次只发键。
    for (const { field, keyField } of BASE_IMAGE_CACHE_FIELDS) {
      const cacheSecretKey = payload.parameters?.[keyField];
      if (cacheSecretKey && payload.parameters?.[field]) confirmedNovelAiBaseImageKeys.add(cacheSecretKey);
    }
  }
  return response;
};

/** 兼容既有调用：只有氛围参考编码时等价于通用缓存重试。 */
export const generateWithVibeCacheRetry = (
  payload, authorization, encodings, cacheKeysSentWithData, requestGeneration,
) => generateWithCacheRetry(payload, authorization, {
  vibeEncodings: encodings, vibeCacheKeysSentWithData: cacheKeysSentWithData,
}, requestGeneration);

const internalWorkerRequest = {
  [INTERNAL_WORKER_REQUEST]: true,
  headers: { host: 'localhost:3000' },
  socket: { remoteAddress: '127.0.0.1', localAddress: '127.0.0.1' },
};

const saveVibeRecovery = async recovery => {
  await mkdir(VIBE_RECOVERY_DIR, { recursive: true });
  const key = `${recovery.vibeId}:${vibeBaseModel(recovery.model)}:${Number(recovery.informationExtracted)}`;
  const file = join(VIBE_RECOVERY_DIR, `${createHash('sha256').update(key).digest('hex')}.json`);
  const temporary = `${file}.tmp`;
  await writeFile(temporary, JSON.stringify(recovery), { encoding: 'utf8', mode: 0o600 });
  await rename(temporary, file);
  pendingVibeRecoveries.set(key, { ...recovery, file });
};

const commitVibeRecovery = async (recovery, req, workerPort) => {
  const stored = await requestWorkerJson(`/api/vibes/${encodeURIComponent(recovery.vibeId)}/encoding-result`, req, workerPort, {
    method: 'POST',
    body: { model: vibeBaseModel(recovery.model), informationExtracted: recovery.informationExtracted, encodingBase64: recovery.encodingBase64 },
  });
  // 确认对应编码确已入库，才能丢弃已付费产物的恢复记录。
  if (stored?.item?.id !== recovery.vibeId || !Array.isArray(stored.item.encodings) || !stored.item.encodings.some(item =>
    item?.id && item.model === vibeBaseModel(recovery.model) && item.informationKnown !== false
      && Number(item.informationExtracted) === recovery.informationExtracted
      && item.encodingHash === createHash('sha256').update(Buffer.from(recovery.encodingBase64, 'base64')).digest('hex'))) {
    throw Object.assign(new Error('Vibe 编码保存失败（未收到有效回执）'), { status: 502 });
  }
  if (recovery.file) await unlink(recovery.file).catch(() => {});
  const key = `${recovery.vibeId}:${vibeBaseModel(recovery.model)}:${Number(recovery.informationExtracted)}`;
  pendingVibeRecoveries.delete(key);
  return stored;
};

const recoverPendingVibeEncodings = async workerPort => {
  await mkdir(VIBE_RECOVERY_DIR, { recursive: true });
  let names;
  try { names = await readdir(VIBE_RECOVERY_DIR); pendingVibeRecoveries.delete(VIBE_RECOVERY_DIR); }
  catch (error) {
    if (error.code !== 'ENOENT') pendingVibeRecoveries.set(VIBE_RECOVERY_DIR, { file: VIBE_RECOVERY_DIR });
    return;
  }
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const file = join(VIBE_RECOVERY_DIR, name);
    let recovery;
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8'));
      if (!parsed || typeof parsed.vibeId !== 'string' || !parsed.vibeId || !Number.isFinite(parsed.informationExtracted)
        || parsed.informationExtracted < 0 || parsed.informationExtracted > 1 || typeof parsed.encodingBase64 !== 'string'
        || Buffer.from(parsed.encodingBase64, 'base64').length < 64) throw new Error('Vibe 恢复记录损坏');
      recovery = { ...parsed, file };
      pendingVibeRecoveries.delete(file);
      const key = `${recovery.vibeId}:${vibeBaseModel(recovery.model)}:${Number(recovery.informationExtracted)}`;
      pendingVibeRecoveries.set(key, recovery);
      await commitVibeRecovery(recovery, internalWorkerRequest, workerPort);
    } catch {
      if (!recovery) pendingVibeRecoveries.set(file, { file });
      // Keep the paid encoding for the next startup or retry. Never log its contents.
    }
  }
};

const generationTasks = new GenerationTasks();
const safeGenerationQueueSnapshot = snapshot => ({
  intervalSeconds: snapshot.intervalSeconds,
  busy: snapshot.busy,
  completed: snapshot.completed,
  total: snapshot.total,
  paused: snapshot.paused,
  pausing: snapshot.pausing,
  waiting: (snapshot.waiting || []).map((item, index) => ({ position: index + 1, total: item.total, completed: item.completed })),
});
export function runAgentGenerationQueue(action, keyHash, tasks, jobs) {
  if (!keyHash) throw Object.assign(new Error('缺少 NovelAI API Key'), { status: 401, code: 'missing_key' });
  if (!['read', 'pause', 'resume', 'cancel'].includes(action)) throw Object.assign(new Error('生成队列操作无效'), { status: 400, code: 'invalid_generation_queue' });
  if (action === 'pause' || action === 'resume') return safeGenerationQueueSnapshot(tasks.pause(keyHash, action === 'pause'));
  if (action === 'cancel') {
    const token = tasks.currentToken(keyHash);
    if (token && jobs?.has(keyHash, token)) jobs.cancel(keyHash, token);
    const result = tasks.cancelAll(keyHash);
    return { ...safeGenerationQueueSnapshot(result), cancelled: result.cancelled };
  }
  return safeGenerationQueueSnapshot(tasks.snapshot(keyHash));
}
export const handleGenerationTaskRequest = async (req, res, lanSecret, tasks = generationTasks, { preferences, saveInterval, jobs } = {}) => {
  if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
  const key = keyHashFromAuthorization(String(req.headers.authorization || ''));
  if (!key) return sendJson(res, 401, { error: '缺少 NovelAI API Key', code: 'missing_key' });
  const token = String(req.headers['x-nai-generation-task'] || '');
  try {
    if (preferences) tasks.setInterval(key, preferences.generationIntervalSeconds, preferences.generationIntervalJitterPercent);
    const placement = req.headers['x-nai-generation-placement'];
    const count = req.headers['x-nai-generation-count'] === undefined ? 1 : Number(req.headers['x-nai-generation-count']);
    if (req.method === 'POST' && placement) return sendJson(res, 200, { success: true, ...tasks.enqueue(key, token, placement, count) });
    if (req.method === 'POST') { tasks.reserve(key, token, count); return sendJson(res, 200, { success: true, ...tasks.status(key, token) }); }
    else if (req.method === 'PUT') return sendJson(res, 200, { success: true, ...tasks.renew(key, token, req.headers['x-nai-generation-completed'] === undefined ? undefined : Number(req.headers['x-nai-generation-completed']), req.headers['x-nai-generation-prepare'] === '1') });
    else if (req.method === 'DELETE') {
      if (req.headers['x-nai-generation-cancel-all'] === '1') {
        const current = tasks.currentToken(key);
        if (current && jobs?.has(key, current)) jobs.cancel(key, current);
        const snapshot = tasks.cancelAll(key);
        return sendJson(res, 200, {
          success: true, cancelled: snapshot.cancelled, paused: snapshot.paused, busy: snapshot.busy,
          completed: snapshot.completed, total: snapshot.total,
          waiting: (snapshot.waiting || []).map(item => ({ position: item.position, total: item.total, completed: item.completed })),
        });
      }
      if (jobs?.has(key, token)) jobs.cancel(key, token);
      else tasks.cancel(key, token);
    }
    else if (req.method === 'GET') return sendJson(res, 200, tasks.snapshot(key));
    else if (req.method === 'PATCH') {
      const action = req.headers['x-nai-generation-action'];
      if (action === 'interval') {
        const seconds = validateGenerationInterval(Number(req.headers['x-nai-generation-interval']));
        const jitterHeader = req.headers['x-nai-generation-interval-jitter'];
        const jitterPercent = jitterHeader === undefined ? undefined : validateGenerationIntervalJitter(Number(jitterHeader));
        await saveInterval?.(seconds, jitterPercent);
        return sendJson(res, 200, tasks.setInterval(key, seconds, jitterPercent));
      }
      if (!['pause', 'resume'].includes(action)) return sendJson(res, 400, { error: '生成队列操作无效', code: 'invalid_generation_queue' });
      return sendJson(res, 200, tasks.pause(key, action === 'pause'));
    }
    else return sendJson(res, 405, { error: 'Method not allowed' });
    return sendJson(res, 200, { success: true });
  } catch (error) { return sendJson(res, error.status || 500, { error: error.message, code: error.code, ...(error.outcome ? { outcome: error.outcome } : {}) }); }
};

// 普通和过程预览共用参考解析，模型校验、编码复用与费用输入保持一致。
const prepareGenerationReferences = async (payload, req, workerPort, { generationProxyUrl, gatewayUrl } = {}) => {
  const localVibes = payload?.parameters?._local_vibes;
  const localCharacterReferences = payload?.parameters?._local_character_references;
  const runtime = getNaiRuntime();
  const capability = getNaiModelCapability(payload?.model, runtime) || {
    supportsVibes: false,
    supportsCharacterReferences: false,
    supportsCharacterReferenceInpainting: false,
    maxCharacters: 6,
  };
  const editOperation = String(payload?.parameters?._local_edit_operation || '');
  const isImageEdit = payload?.action === 'infill' || payload?.action === 'img2img'
    || editOperation === 'inpaint' || editOperation === 'outpaint' || editOperation === 'image-to-image';
  const isInpaintEdit = isImageEdit && editOperation !== 'image-to-image';
  const allowsVibes = !isImageEdit || editOperation === 'image-to-image';
  const allowsCharacterReferences = isInpaintEdit
    ? capability.supportsCharacterReferenceInpainting === true
    : capability.supportsCharacterReferences === true;
  const characterPromptCount = Array.isArray(payload?.parameters?.v4_prompt?.caption?.char_captions)
    ? payload.parameters.v4_prompt.caption.char_captions.length
    : 0;
  const maxCharacters = Math.max(1, Number(capability.maxCharacters) || 6);
  if (characterPromptCount > maxCharacters) {
    throw Object.assign(new Error(`当前模型最多支持 ${maxCharacters} 个角色提示词`), { status: 400 });
  }
  if (localVibes?.enabled && localVibes?.slots?.length && !capability.supportsVibes) {
    throw Object.assign(new Error('当前模型不支持 Vibe Transfer'), { status: 400 });
  }
  if (localVibes?.enabled && localVibes?.slots?.length && !allowsVibes) {
    throw Object.assign(new Error('局部重绘和扩图不发送 Vibe Transfer'), { status: 400 });
  }
  if (localCharacterReferences?.enabled && localCharacterReferences?.slots?.length && !allowsCharacterReferences) {
    throw Object.assign(new Error('当前模型或编辑模式不支持精准参考'), { status: 400 });
  }
  if (localVibes?.enabled && localVibes?.slots?.length && localCharacterReferences?.enabled && localCharacterReferences?.slots?.length) {
    throw Object.assign(new Error('Vibe Transfer 与精准参考不能同时使用'), { status: 400 });
  }
  let resolvedVibeEncodings = null;
  let vibeCacheKeysSentWithData = new Set();
  // 官方直连才复用参考图缓存；网关与云队列的原始字段各不相同，不能共用一份数据。
  let preciseReferenceImages = null;
  let preciseCacheKeysSentWithData = new Set();
  // 底图、蒙版与单张参考图的原图留作缓存失效时补发。
  let baseImageOriginals = null;
  let baseImageKeysOmitted = new Set();
  if (localVibes?.enabled && Array.isArray(localVibes.slots) && localVibes.slots.length) {
    const slots = localVibes.slots.slice(0, 16);
    if (slots.some(slot => typeof slot.strength !== 'number' || !Number.isFinite(slot.strength))) throw Object.assign(new Error('Vibe 强度必须是有限数值'), { status: 400 });
    if (localVibes.slots.length > 16) throw Object.assign(new Error('一次最多使用 16 个 Vibe'), { status: 400 });
    const resolved = await Promise.all(slots.map(slot => vibeEncodingMemoryCache.get(
      `${slot.vibeId}:${slot.encodingId}`,
      () => requestWorkerJson(`/api/vibes/${encodeURIComponent(slot.vibeId)}/encodings/${encodeURIComponent(slot.encodingId)}/data`, req, workerPort)
    )));
    for (const item of resolved) {
      if (item.variant?.model !== vibeBaseModel(payload.model)) throw Object.assign(new Error('Vibe 编码与当前生成模型不匹配，请在管理中选择对应模型的编码；不会自动重新编码'), { status: 400 });
      if (typeof item.encoding !== 'string' || Buffer.from(item.encoding, 'base64').length < 64) throw Object.assign(new Error('Vibe 永久编码缺失或已损坏'), { status: 400 });
    }
    resolvedVibeEncodings = resolved.map(item => item.encoding);
    delete payload.parameters.reference_image_multiple;
    delete payload.parameters.reference_information_extracted_multiple;
    delete payload.parameters.reference_image_multiple_cached;
    // 中转／成员网关与官方不能共用远端缓存命中；完整发送已有编码，不因缓存拒绝重发生图。
    payload.parameters.reference_image_multiple_cached = buildCachedVibeReferences(resolvedVibeEncodings,
      (generationProxyUrl || gatewayUrl) ? new Set(resolvedVibeEncodings.map(getVibeCacheSecretKey)) : null);
    payload.parameters.reference_strength_multiple = localVibes.normalizeStrengths === false
      ? slots.map(slot => slot.strength)
      : normalizeVibeStrengths(slots);
    payload.parameters.normalize_reference_strength_multiple = false;
    if (payload.parameters.reference_image_multiple_cached.length !== payload.parameters.reference_strength_multiple.length) {
      throw Object.assign(new Error('Vibe 编码与强度数量不一致'), { status: 400 });
    }
    vibeCacheKeysSentWithData = new Set(payload.parameters.reference_image_multiple_cached
      .filter(item => item.data)
      .map(item => item.cache_secret_key));
  }
  if (payload?.parameters) {
    delete payload.parameters._local_vibes;
    const characterSlots = localCharacterReferences?.enabled && Array.isArray(localCharacterReferences.slots)
      ? localCharacterReferences.slots
      : [];
    clearPreciseReferenceParameters(payload.parameters);
    if (characterSlots.length) {
      if (!allowsCharacterReferences) throw Object.assign(new Error('当前模型或编辑模式不支持精准参考'), { status: 400 });
      if (characterSlots.length > 16) throw Object.assign(new Error('一次最多使用 16 个精准参考'), { status: 400 });
      if (characterSlots.some(slot => typeof slot?.assetId !== 'string' || !slot.assetId.trim())) {
        throw Object.assign(new Error('精准参考缺少有效的本地资产 ID'), { status: 400 });
      }
      const effectiveSlots = filterEffectiveCharacterReferences(characterSlots, capability, isInpaintEdit);
      if (effectiveSlots.length) {
        const imageMode = capability.resizeCharacterReferences
          ? 'resize'
          : capability.bucketCharacterReferences
            ? 'bucket'
            : 'raw';
        const resolved = await Promise.all(effectiveSlots.map(async slot => {
          const image = await requestWorkerBuffer(
            `/api/character-references/${encodeURIComponent(slot.assetId)}/image`, req, workerPort
          );
          if (image.status >= 400 || !image.buffer.length) {
            throw Object.assign(new Error(`精准参考“${slot.assetName || slot.assetId}”的原图不存在`), { status: image.status || 404 });
          }
          const etag = String(image.headers.etag || image.headers['last-modified'] || 'immutable');
          return {
            data: await preparePreciseReferenceImage(`${slot.assetId}:${etag}:${imageMode}`, image.buffer, imageMode),
            mimeType: 'image/png',
          };
        }));
        try {
          const built = buildPreciseReferenceParameters(effectiveSlots, resolved, {
            supportsOutfitReferences: capability.supportsOutfitReferences === true,
            supportsFidelity: capability.supportsCharacterReferenceFidelity !== false,
            strengthMax: capability.characterReferenceStrengthMax,
          });
          Object.assign(payload.parameters, built);
          preciseReferenceImages = built.director_reference_images;
          if (gatewayUrl) {
            toCachedPreciseReferenceParameters(payload.parameters);
          } else if (!generationProxyUrl) {
            // 官方直连复用官方服务端缓存；云队列仍发送原始 director_reference_images。
            toCachedPreciseReferenceParameters(payload.parameters, { reuseServerCache: true });
            preciseCacheKeysSentWithData = new Set(payload.parameters.director_reference_images_cached
              .filter(item => item.data)
              .map(item => item.cache_secret_key));
          }
        } catch (error) {
          throw Object.assign(new Error(error?.message || '精准参考参数无效'), { status: 400 });
        }
      }
    }
    // 底图缓存只用于官方直连：中转站与云队列不认识缓存键，仍每次都带原图。
    if (!gatewayUrl && !generationProxyUrl) {
      baseImageOriginals = Object.fromEntries(BASE_IMAGE_CACHE_FIELDS
        .filter(({ field }) => typeof payload.parameters[field] === 'string' && payload.parameters[field])
        .map(({ field }) => [field, payload.parameters[field]]));
      baseImageKeysOmitted = toCachedBaseImageParameters(payload.parameters, { reuseServerCache: true });
    }
  }
  return {
    resolvedVibeEncodings, vibeCacheKeysSentWithData, preciseReferenceImages, preciseCacheKeysSentWithData,
    baseImageOriginals, baseImageKeysOmitted,
  };
};

export const handleGenerateRequest = async (req, res, lanSecret, workerPort, cloudQueue, queuePreferences, requestRemote, {
  generationTimeoutMs = 300_000, settleGeneration = settleSuccessfulNovelAiGeneration,
  prepareBilling = prepareNovelAiBilling, tasks = generationTasks, gatewayUrl = '',
} = {}) => {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
  const authorization = String(req.headers.authorization || '');
  if (!authorization.startsWith('Bearer ')) return sendJson(res, 401, { error: '缺少 NovelAI API Key' });

  const queueEnabled = Boolean(gatewayUrl) || queuePreferences.enabled === true && Boolean(queuePreferences.serviceUrl);
  const generationProxyUrl = gatewayUrl ? `${gatewayUrl}/ai/generate-image` : queueEnabled ? getCloudQueueGenerationUrl(queuePreferences.serviceUrl) : null;
  const keyHash = keyHashFromAuthorization(authorization);
  const requestedTaskId = String(req.headers['x-nai-queue-task-id'] || '');
  const queueTaskId = /^[a-zA-Z0-9-]{8,80}$/.test(requestedTaskId) ? requestedTaskId : randomUUID();
  const queueGreeting = String(queuePreferences.greeting || '').slice(0, 15);
  const showQueueGreeting = queuePreferences.showGreeting !== false;
  const requestController = new AbortController();
  let queueLock = null;
  let finishGeneration;
  let requestAborted = false;
  let generationSubmitted = false;
  let responseCompleted = false;
  const abortRequest = () => {
    if (responseCompleted || res.writableEnded || generationSubmitted && !generationProxyUrl) return;
    requestAborted = true;
    requestController.abort(new DOMException('用户已取消排队', 'AbortError'));
  };
  req.once('aborted', abortRequest);
  res.once('close', abortRequest);
  if (queueEnabled) {
    // 同 Key 同 taskId 仍在途时明确拒绝，避免覆盖在途 controller 或把取消串到别的任务。
    try {
      cloudQueue.claim(keyHash, queueTaskId, { phase: 'preparing', proxy: Boolean(generationProxyUrl), cancelable: true, controller: requestController });
    } catch (error) {
      req.off('aborted', abortRequest);
      res.off('close', abortRequest);
      return sendJson(res, Number(error.status) || 409, { error: error.message, code: error.code });
    }
  }
  const releaseQueue = async () => {
    const lock = queueLock;
    queueLock = null;
    return cloudQueue.release(lock, requestController.signal.aborted);
  };
  const queueHeaders = () => queueEnabled ? {
    'X-Nai-Queue-Task-Id': queueTaskId,
    ...(cloudQueue.get(keyHash, queueTaskId)?.cleanupError ? { 'X-Nai-Queue-Cleanup-Failed': '1' } : {}),
  } : {};

  try {
    const taskOwnerHeader = isLoopbackIp(req.socket?.remoteAddress) ? String(req.headers['x-nai-task-owner'] || '').trim() : '';
    const taskKeyHash = /^[a-f0-9]{64}$/.test(taskOwnerHeader) ? taskOwnerHeader : keyHash;
    // Key 池批内切 Key 时保留批任务原主 Key 的间隔配置，不因副 Key 未配间隔而覆写。
    if (taskKeyHash === keyHash && queuePreferences.generationIntervalSeconds !== undefined) tasks.setInterval(taskKeyHash, queuePreferences.generationIntervalSeconds, queuePreferences.generationIntervalJitterPercent);
    finishGeneration = tasks.enter(taskKeyHash, String(req.headers['x-nai-generation-task'] || ''));
    const rawBody = await readRequestBody(req, GENERATION_REQUEST_LIMIT);
    let payload;
    try { payload = JSON.parse(rawBody.toString('utf8')); } catch { return sendJson(res, 400, { error: '生图请求不是有效 JSON' }); }
    if (gatewayUrl && payload?.parameters) delete payload.parameters.stream;
    const { resolvedVibeEncodings, vibeCacheKeysSentWithData, preciseReferenceImages, preciseCacheKeysSentWithData, baseImageOriginals, baseImageKeysOmitted } = await prepareGenerationReferences(
      payload, req, workerPort, { generationProxyUrl, gatewayUrl },
    );
    const settlementPayload = JSON.parse(JSON.stringify(payload));
    if (payload.parameters) {
      delete payload.parameters._local_edit_operation;
      delete payload.parameters._local_focused_inpainting;
      delete payload.parameters._local_minimum_context_area;
    }
    if (queueEnabled && !generationProxyUrl) {
      queueLock = await cloudQueue.join({
        apiKey: authorization.slice(7).trim(),
        keyHash,
        taskId: queueTaskId,
        greeting: queueGreeting,
        showGreeting: showQueueGreeting,
        serviceUrl: queuePreferences.serviceUrl,
        signal: requestController.signal,
      });
      cloudQueue.update(keyHash, queueTaskId, { phase: 'generating', position: 0, cancelable: false, controller: requestController });
      await delay(1000, requestController.signal);
    }
    if (generationProxyUrl) cloudQueue.update(keyHash, queueTaskId, { phase: 'waiting', position: null, queueSize: null, cancelable: true });
    const billing = await prepareBilling({ payload: settlementPayload, authorization, requestRemote, signal: requestController.signal });
    // 排队耗时不占用上游生成时限；持锁直到响应体完整接收。
    const generationSignal = AbortSignal.any([requestController.signal, AbortSignal.timeout(generationTimeoutMs)]);
    generationSignal.throwIfAborted();
    generationSubmitted = true;
    const upstreamStartedAt = Date.now();
    const response = !generationProxyUrl && (resolvedVibeEncodings?.length || preciseReferenceImages?.length || baseImageKeysOmitted?.size)
      ? await generateWithCacheRetry(
        payload,
        authorization,
        { vibeEncodings: resolvedVibeEncodings || [], vibeCacheKeysSentWithData, preciseImages: preciseReferenceImages, preciseCacheKeysSentWithData, baseImageOriginals },
        (nextPayload, nextAuthorization) => fetchNovelAiGeneration(nextPayload, nextAuthorization, generationSignal, requestRemote),
      )
      : await fetchNovelAiGeneration(payload, authorization, generationSignal, requestRemote, generationProxyUrl || NAI_GENERATE_URL);
    generationSignal.throwIfAborted();
    if (generationProxyUrl) cloudQueue.update(keyHash, queueTaskId, { phase: 'generating', cancelable: false });
    const responseBody = Buffer.from(await response.arrayBuffer());
    const generationDurationMs = response.ok ? Math.max(1, Date.now() - upstreamStartedAt) : undefined;
    // 后台任务用现有 final/用量回执提前保存；公开 ZIP 调用仍保留完整头部回执。
    const resultEvents = response.ok && req.headers['x-nai-generation-response'] === 'events'
      && /^[a-zA-Z0-9-]{16,80}$/.test(String(req.headers['x-nai-generation-task'] || ''));
    let outputError;
    if (resultEvents) {
      const estimatedCost = billing.subscription ? billingForPayload(settlementPayload, billing.runtime, billing.opusSubscriber, billing.exhausted).cost : undefined;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Accel-Buffering': 'no',
        ...(Number.isFinite(estimatedCost) ? { 'X-Nai-Anlas-Estimated-Spent': String(estimatedCost) } : {}),
        ...(generationDurationMs !== undefined ? { 'X-Nai-Generation-Duration-Ms': String(generationDurationMs) } : {}),
        ...queueHeaders(),
      });
      try {
        const output = await readGenerationResponse(new Response(responseBody));
        if (!res.destroyed) res.write(`event: final\ndata: ${JSON.stringify({ image: `data:${output.mime};base64,${output.bytes.toString('base64')}`, ...(output.seed === undefined ? {} : { seed: output.seed }), ...(generationDurationMs !== undefined ? { durationMs: generationDurationMs } : {}) })}\n\n`);
      } catch (cause) { outputError = cause; }
    }
    let estimatedCost, anlasBudget, accountingError, accountingFailed = false;
    if (response.ok) {
      try {
        ({ estimatedCost, anlasBudget, accountingError, accountingFailed = false } = await settleGeneration({ payload: settlementPayload, authorization, keyHash, req, workerPort, requestRemote, billing }));
      } catch (cause) {
        // 已收到成品，记账失败不能变成生图失败并诱发重复付费；ZIP 与 SSE 语义相同。
        accountingFailed = true;
        accountingError = describeAccountingFailure('本地记账', cause);
      }
    }
    if (resultEvents) {
      if (!res.destroyed) res.write(`event: nai_usage\ndata: ${JSON.stringify({ estimatedSpent: estimatedCost, remaining: anlasBudget?.remaining, accountingFailed, ...(accountingFailed ? { accountingError: accountingError || '本地用量记录未完整保存' } : {}) })}\n\n`);
      await releaseQueue();
      const cleanupError = cloudQueue.get(keyHash, queueTaskId)?.cleanupError;
      if (queueEnabled) cloudQueue.update(keyHash, queueTaskId, { phase: outputError ? 'error' : 'completed', cancelable: false, controller: null, ...(outputError ? { error: outputError.message } : {}) });
      responseCompleted = true;
      if (!res.destroyed) {
        if (cleanupError) res.write(`event: nai_queue_cleanup_error\ndata: ${JSON.stringify({ message: cleanupError })}\n\n`);
        if (outputError) res.write(`event: error\ndata: ${JSON.stringify({ message: outputError.message, code: outputError.code || 'generation_output_invalid' })}\n\n`);
        res.end();
      }
      return;
    }
    const headers = {
      'Content-Type': response.headers.get('content-type') || 'application/octet-stream',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(Number.isFinite(estimatedCost) ? { 'X-Nai-Anlas-Estimated-Spent': String(estimatedCost) } : {}),
      ...(generationDurationMs !== undefined ? { 'X-Nai-Generation-Duration-Ms': String(generationDurationMs) } : {}),
      ...(accountingFailed ? { 'X-Nai-Anlas-Accounting-Failed': '1' } : {}),
      ...(accountingFailed && accountingError ? { 'X-Nai-Anlas-Accounting-Error': encodeURIComponent(accountingError) } : {}),
      ...(anlasBudget ? { 'X-Nai-Anlas-Remaining': String(anlasBudget.remaining) } : {}),
      ...queueHeaders(),
    };
    const contentLength = response.headers.get('content-length');
    const contentDisposition = response.headers.get('content-disposition');
    if (contentLength) headers['Content-Length'] = contentLength;
    if (contentDisposition) headers['Content-Disposition'] = contentDisposition;
    // 先交付成品：公共队列 complete/leave 的往返不阻塞图片，但内部在途锁仍持到清理结束。
    responseCompleted = true;
    if (!res.destroyed) {
      res.writeHead(response.status, headers);
      res.end(responseBody);
    }
    await releaseQueue();
    if (queueEnabled) cloudQueue.update(keyHash, queueTaskId, {
      phase: response.ok ? 'completed' : 'error',
      error: response.ok ? undefined : `NovelAI 请求失败 (${response.status})`,
      cancelable: false, controller: null,
    });
    return;
  } catch (error) {
    await releaseQueue();
    if (queueEnabled) cloudQueue.update(keyHash, queueTaskId, {
      phase: requestAborted || error?.name === 'AbortError' ? 'cancelled' : 'error',
      error: requestAborted ? '已取消排队' : (error.message || '队列服务不可用'),
      cancelable: false,
      controller: null,
    });
    if (res.destroyed) return;
    if (res.headersSent) return res.destroy(error);
    for (const [name, value] of Object.entries(queueHeaders())) res.setHeader(name, value);
    if (error?.code === 'CLOUD_QUEUE_UNAVAILABLE') return sendJson(res, 503, { error: `公共队列服务不可用：${error.message}`, code: error.code });
    if (requestAborted || error?.name === 'AbortError') return sendJson(res, 499, { error: '已取消排队', code: 'QUEUE_CANCELLED' });
    if (Number(error.status)) return sendJson(res, Number(error.status), { error: error.message, code: error.code });
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    if (generationProxyUrl) return sendJson(res, timedOut ? 504 : 502, {
      error: timedOut ? '生图中转等待超时，请检查中转服务状态' : '无法连接生图中转，请检查服务地址和网络',
      code: timedOut ? 'NAI_PROXY_TIMEOUT' : 'NAI_PROXY_UNREACHABLE',
    });
    return sendJson(res, timedOut ? 504 : 502, {
      error: timedOut
        ? '电脑连接 NovelAI 超时，请检查电脑 VPN 后重试'
        : '电脑无法连接 NovelAI，请检查电脑 VPN 是否正常连接',
      code: timedOut ? 'NAI_PROXY_TIMEOUT' : 'NAI_PROXY_UNREACHABLE',
    });
  } finally {
    // 公共队列释放结束后才放下生成锁，否则下一张会提前抢到公共锁。
    await releaseQueue();
    // 活动记录不会被 TTL 清理，参数校验失败等提前返回也必须收尾，避免永久占用 taskId。
    if (queueEnabled) {
      const record = cloudQueue.get(keyHash, queueTaskId);
      if (record && !CLOUD_QUEUE_TERMINAL_PHASES.has(record.phase)) {
        cloudQueue.update(keyHash, queueTaskId, {
          phase: requestAborted ? 'cancelled' : 'error',
          error: requestAborted ? '已取消排队' : (record.error || '排队请求未完成'),
          cancelable: false, controller: null,
        });
      }
    }
    finishGeneration?.();
    req.off('aborted', abortRequest);
    res.off('close', abortRequest);
  }
};

export const handleGenerateStreamRequest = async (req, res, lanSecret, workerPort, cloudQueue, queuePreferences, requestRemote, {
  generationTimeoutMs = 300_000, settleGeneration = settleSuccessfulNovelAiGeneration,
  prepareBilling = prepareNovelAiBilling, tasks = generationTasks, gatewayUrl = '',
} = {}) => {
  // 成员网关也提供 /ai/generate-image-stream（实测 event: intermediate + base64 帧与官方一致），
  // 流式与普通 ZIP 共用同一套参考图缓存改写，不再一律降级成 ZIP。
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
  const authorization = String(req.headers.authorization || '');
  if (!authorization.startsWith('Bearer ')) return sendJson(res, 401, { error: '缺少 NovelAI API Key' });

  const queueEnabled = queuePreferences.enabled === true && Boolean(queuePreferences.serviceUrl);
  const generationProxyUrl = queueEnabled ? getCloudQueueGenerationUrl(queuePreferences.serviceUrl, true) : null;
  /** 成员网关走它自己的流式端点；否则沿用云队列或官方地址。 */
  const streamUrl = gatewayUrl ? `${gatewayUrl}/ai/generate-image-stream` : generationProxyUrl || NAI_GENERATE_STREAM_URL;
  const keyHash = keyHashFromAuthorization(authorization);
  const requestedTaskId = String(req.headers['x-nai-queue-task-id'] || '');
  const queueTaskId = /^[a-zA-Z0-9-]{8,80}$/.test(requestedTaskId) ? requestedTaskId : randomUUID();
  const requestController = new AbortController();
  let queueLock = null;
  let finishGeneration;
  let requestAborted = false;
  let generationSubmitted = false;
  let responseCompleted = false;
  const abortRequest = () => {
    if (responseCompleted || res.writableEnded || generationSubmitted && !generationProxyUrl) return;
    requestAborted = true;
    requestController.abort(new DOMException('用户已取消排队', 'AbortError'));
  };
  req.once('aborted', abortRequest);
  res.once('close', abortRequest);
  if (queueEnabled) {
    // 同 Key 同 taskId 仍在途时明确拒绝，避免覆盖在途 controller 或把取消串到别的任务。
    try {
      cloudQueue.claim(keyHash, queueTaskId, { phase: 'preparing', proxy: Boolean(generationProxyUrl), cancelable: true, controller: requestController });
    } catch (error) {
      req.off('aborted', abortRequest);
      res.off('close', abortRequest);
      return sendJson(res, Number(error.status) || 409, { error: error.message, code: error.code });
    }
  }
  const releaseQueue = async () => {
    const lock = queueLock;
    queueLock = null;
    await cloudQueue.release(lock, requestController.signal.aborted);
    const cleanupError = cloudQueue.get(keyHash, queueTaskId)?.cleanupError;
    if (cleanupError && !res.destroyed) {
      if (res.headersSent) res.write(`\n\nevent: nai_queue_cleanup_error\ndata: ${JSON.stringify({ message: cleanupError })}\n\n`);
      else {
        res.setHeader('X-Nai-Queue-Task-Id', queueTaskId);
        res.setHeader('X-Nai-Queue-Cleanup-Failed', '1');
      }
    }
  };

  try {
    const taskOwnerHeader = isLoopbackIp(req.socket?.remoteAddress) ? String(req.headers['x-nai-task-owner'] || '').trim() : '';
    const taskKeyHash = /^[a-f0-9]{64}$/.test(taskOwnerHeader) ? taskOwnerHeader : keyHash;
    // Key 池批内切 Key 时保留批任务原主 Key 的间隔配置，不因副 Key 未配间隔而覆写。
    if (taskKeyHash === keyHash && queuePreferences.generationIntervalSeconds !== undefined) tasks.setInterval(taskKeyHash, queuePreferences.generationIntervalSeconds, queuePreferences.generationIntervalJitterPercent);
    finishGeneration = tasks.enter(taskKeyHash, String(req.headers['x-nai-generation-task'] || ''));
    const rawBody = await readRequestBody(req, GENERATION_REQUEST_LIMIT);
    let payload;
    try { payload = JSON.parse(rawBody.toString('utf8')); } catch { return sendJson(res, 400, { error: '生图请求不是有效 JSON' }); }
    const runtime = getNaiRuntime();
    if (!runtime.streamedModels.includes(payload?.model)) {
      return sendJson(res, 400, { error: '当前模型不支持生成过程预览，请关闭该设置后重试' });
    }
    if (!payload.parameters || typeof payload.parameters !== 'object') {
      return sendJson(res, 400, { error: '生图请求缺少 parameters' });
    }
    const { resolvedVibeEncodings, vibeCacheKeysSentWithData, preciseReferenceImages, preciseCacheKeysSentWithData, baseImageOriginals, baseImageKeysOmitted } = await prepareGenerationReferences(
      payload, req, workerPort, { generationProxyUrl, gatewayUrl },
    );
    const settlementPayload = JSON.parse(JSON.stringify(payload));
    delete payload.parameters._local_edit_operation;
    delete payload.parameters._local_focused_inpainting;
    delete payload.parameters._local_minimum_context_area;
    payload.parameters.stream = 'sse';

    if (queueEnabled && !generationProxyUrl) {
      queueLock = await cloudQueue.join({
        apiKey: authorization.slice(7).trim(),
        keyHash,
        taskId: queueTaskId,
        greeting: String(queuePreferences.greeting || '').slice(0, 15),
        showGreeting: queuePreferences.showGreeting !== false,
        serviceUrl: queuePreferences.serviceUrl,
        signal: requestController.signal,
      });
      cloudQueue.update(keyHash, queueTaskId, { phase: 'generating', position: 0, cancelable: false, controller: requestController });
      await delay(1000, requestController.signal);
    }
    if (generationProxyUrl) cloudQueue.update(keyHash, queueTaskId, { phase: 'waiting', position: null, queueSize: null, cancelable: true });
    const billing = await prepareBilling({ payload: settlementPayload, authorization, requestRemote, signal: requestController.signal });

    const generationSignal = AbortSignal.any([requestController.signal, AbortSignal.timeout(generationTimeoutMs)]);
    generationSignal.throwIfAborted();
    generationSubmitted = true;
    const upstreamStartedAt = Date.now();
    const upstream = !gatewayUrl && !generationProxyUrl && (resolvedVibeEncodings?.length || preciseReferenceImages?.length || baseImageKeysOmitted?.size)
      ? await generateWithCacheRetry(payload, authorization,
        { vibeEncodings: resolvedVibeEncodings || [], vibeCacheKeysSentWithData, preciseImages: preciseReferenceImages, preciseCacheKeysSentWithData, baseImageOriginals },
        (nextPayload, nextAuthorization) => fetchNovelAiGenerationStream(nextPayload, nextAuthorization, generationSignal, requestRemote, streamUrl))
      : await fetchNovelAiGenerationStream(payload, authorization, generationSignal, requestRemote, streamUrl);
    generationSignal.throwIfAborted();
    if (generationProxyUrl) cloudQueue.update(keyHash, queueTaskId, { phase: 'generating', cancelable: false });
    if (!upstream.ok) {
      const detail = parseHttpError(await upstream.text(), upstream.status, `NovelAI HTTP ${upstream.status}`);
      throw Object.assign(new Error(detail.message), { status: upstream.status, ...(detail.code ? { code: detail.code } : {}) });
    }
    if (!upstream.body) throw Object.assign(new Error('NovelAI 流式接口没有返回响应体'), { status: 502 });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Accel-Buffering': 'no',
      'X-Nai-Upstream-Started-At': String(upstreamStartedAt),
      // 提前保存沿用本轮结算快照的估算，不能等流尾才补编辑历史的费用。
      ...(billing.subscription ? { 'X-Nai-Anlas-Estimated-Spent': String(billingForPayload(settlementPayload, billing.runtime, billing.opusSubscriber, billing.exhausted).cost) } : {}),
      ...(queueEnabled ? { 'X-Nai-Queue-Task-Id': queueTaskId } : {}),
    });
    const upstreamContentType = String(upstream.headers.get('content-type') || '').toLowerCase();
    const isBinaryStream = upstreamContentType.includes('application/octet-stream')
      || upstreamContentType.includes('msgpack')
      || upstreamContentType.includes('application/zip')
      || upstreamContentType.startsWith('image/');
    let finalSeen = false;
    let finalDurationMs;
    let upstreamErrorSeen = false;
    let upstreamErrorMessage = '';
    if (!isBinaryStream) {
      const decoder = new TextDecoder();
      const observer = createSseEventObserver(event => {
        if (event === 'final') {
          finalSeen = true;
          if (finalDurationMs === undefined) finalDurationMs = Math.max(1, Date.now() - upstreamStartedAt);
        }
        if (event === 'error') upstreamErrorSeen = true;
      });
      const reader = upstream.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          observer.push(decoder.decode(value, { stream: !done }));
          if (value?.byteLength && !res.destroyed) res.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
          if (done) break;
        }
      } catch (cause) {
        // 完整 final 已交付后仍应结算；上游收尾断开不能跳过本地记账。
        if (!finalSeen) throw cause;
      } finally { reader.releaseLock(); }
      observer.finish();
    } else {
      // 拼车等成员网关的 /ai/generate-image-stream 返回二进制 MsgPack 帧（或 ZIP / 原图）；
      // 统一解包并转为标准 SSE 事件交付前端，同时保留未标 Content-Type 的纯文本 SSE 兼容。
      const upstreamBytes = Buffer.from(await upstream.arrayBuffer());
      const headText = upstreamBytes.subarray(0, 64).toString('utf8').trimStart();
      if (/^(?:event:|data:|:)/.test(headText)) {
        const observer = createSseEventObserver(event => {
          if (event === 'final') {
            finalSeen = true;
            if (finalDurationMs === undefined) finalDurationMs = Math.max(1, Date.now() - upstreamStartedAt);
          }
          if (event === 'error') upstreamErrorSeen = true;
        });
        observer.push(upstreamBytes.toString('utf8'));
        observer.finish();
        if (!res.destroyed) res.write(upstreamBytes);
      } else {
        const emitImageEvent = (eventType, imageBytes, extra = {}) => {
          const buf = Buffer.isBuffer(imageBytes) ? imageBytes : Buffer.from(imageBytes);
          if (!buf.length) return;
          const mime = sniffBinaryImageMime(buf) || 'image/png';
          const image = `data:${mime};base64,${buf.toString('base64')}`;
          if (eventType === 'final') {
            finalSeen = true;
            if (finalDurationMs === undefined) finalDurationMs = Math.max(1, Date.now() - upstreamStartedAt);
          }
          if (!res.destroyed) {
            res.write(`event: ${eventType}\ndata: ${JSON.stringify({ image, ...(eventType === 'final' && finalDurationMs !== undefined ? { durationMs: finalDurationMs } : {}), ...extra })}\n\n`);
          }
        };
        const rawMime = sniffBinaryImageMime(upstreamBytes);
        if (rawMime) {
          emitImageEvent('final', upstreamBytes);
        } else if (upstreamBytes.length >= 4 && upstreamBytes[0] === 0x50 && upstreamBytes[1] === 0x4b) {
          const output = await readGenerationResponse(new Response(upstreamBytes));
          emitImageEvent('final', output.bytes, output.seed === undefined ? {} : { seed: output.seed });
        } else {
          const frames = parseNovelAiMsgpackStream(upstreamBytes);
          for (const frame of frames) {
            const type = String(frame.event_type || '').toLowerCase();
            if ((type === 'intermediate' || type === 'final') && frame.image) {
              const imageBytes = Buffer.isBuffer(frame.image) || frame.image instanceof Uint8Array
                ? frame.image
                : typeof frame.image === 'string' ? Buffer.from(frame.image, 'base64') : null;
              if (imageBytes?.length) {
                emitImageEvent(type, imageBytes, {
                  ...(Number.isFinite(frame.step_ix) ? { step_ix: frame.step_ix } : {}),
                  ...(Number.isFinite(frame.seed) ? { seed: frame.seed } : {}),
                });
              }
            } else if (type === 'error') {
              upstreamErrorSeen = true;
              upstreamErrorMessage = String(frame.message || '').trim();
            }
          }
        }
      }
    }

    if (!finalSeen) {
      const message = upstreamErrorMessage || (upstreamErrorSeen ? 'NovelAI 流式生成失败' : '流式响应结束但没有最终图片');
      if (queueEnabled) cloudQueue.update(keyHash, queueTaskId, { phase: 'error', error: message, cancelable: false, controller: null });
      res.write(`\n\nevent: error\ndata: ${JSON.stringify({ message })}\n\n`);
      await releaseQueue();
      responseCompleted = true;
      return res.end();
    }

    try {
      const { estimatedCost, anlasBudget, accountingFailed, accountingError } = await settleGeneration({
        payload: settlementPayload, authorization, keyHash, req, workerPort, requestRemote, billing,
      });
      res.write(`\n\nevent: nai_usage\ndata: ${JSON.stringify({
        keyHash,
        remaining: anlasBudget?.remaining,
        estimatedSpent: estimatedCost,
        ...(finalDurationMs !== undefined ? { durationMs: finalDurationMs } : {}),
        refreshPersonal: true,
        accountingFailed: accountingFailed === true,
        ...(accountingFailed ? { accountingError: accountingError || '本地用量记录未完整保存' } : {}),
      })}\n\n`);
      if (accountingFailed) res.write(`\n\nevent: nai_usage_error\ndata: ${JSON.stringify({ message: accountingError || '本地用量记录未完整保存' })}\n\n`);
    } catch (accountingError) {
      // 图片已经由 NovelAI 成功生成，结算异常单独上报，绝不能触发前端再次生图。
      res.write(`\n\nevent: nai_usage_error\ndata: ${JSON.stringify({ message: describeAccountingFailure('本地记账', accountingError) })}\n\n`);
    }
    await releaseQueue();
    if (queueEnabled) cloudQueue.update(keyHash, queueTaskId, { phase: 'completed', cancelable: false, controller: null });
    responseCompleted = true;
    return res.end();
  } catch (error) {
    await releaseQueue();
    const cancelled = requestAborted || error?.name === 'AbortError';
    const message = cancelled ? '已取消排队' : (error?.message || '流式生成失败');
    if (queueEnabled) cloudQueue.update(keyHash, queueTaskId, { phase: cancelled ? 'cancelled' : 'error', error: message, cancelable: false, controller: null });
    if (res.headersSent) {
      if (!res.destroyed) {
        res.write(`\n\nevent: error\ndata: ${JSON.stringify({ message })}\n\n`);
        responseCompleted = true;
        res.end();
      }
      return;
    }
    if (error?.code === 'CLOUD_QUEUE_UNAVAILABLE') return sendJson(res, 503, { error: `公共队列服务不可用：${error.message}`, code: error.code });
    if (cancelled) return sendJson(res, 499, { error: message, code: 'QUEUE_CANCELLED' });
    return sendJson(res, Number(error.status) || (error?.name === 'TimeoutError' ? 504 : 502), { error: message, code: error.code });
  } finally {
    // 公共队列释放结束后才放下生成锁，否则下一张会提前抢到公共锁。
    if (queueLock) await releaseQueue();
    // 活动记录不会被 TTL 清理，参数校验失败等提前返回也必须收尾，避免永久占用 taskId。
    if (queueEnabled) {
      const record = cloudQueue.get(keyHash, queueTaskId);
      if (record && !CLOUD_QUEUE_TERMINAL_PHASES.has(record.phase)) {
        cloudQueue.update(keyHash, queueTaskId, {
          phase: requestAborted ? 'cancelled' : 'error',
          error: requestAborted ? '已取消排队' : (record.error || '排队请求未完成'),
          cancelable: false, controller: null,
        });
      }
    }
    finishGeneration?.();
    req.off('aborted', abortRequest);
    res.off('close', abortRequest);
  }
};

const extractGatewayErrorText = detail => {
  const text = String(detail || '').trim();
  if (!text) return '';
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed?.error === 'string' && parsed.error.trim()) return parsed.error.trim();
    if (typeof parsed?.message === 'string' && parsed.message.trim()) return parsed.message.trim();
  } catch { /* 非 JSON 响应直接按纯文本返回 */ }
  return text;
};

// 第三方/拼车网关未必实现全部官方扩展接口，遇到 404/405/501 时转为可读提示而非裸 JSON。
const formatCustomGatewayFeatureError = (status, detail, featureLabel, endpointPath, fallbackLabel) => {
  if (status === 404 || status === 405 || status === 501) {
    return `当前自定义网关暂不支持${featureLabel}（未开放 ${endpointPath}），请切换官方直连 Key 或联系网关提供方`;
  }
  return extractGatewayErrorText(detail) || `${fallbackLabel} (${status})`;
};

export const handleVibeEncodeRequest = async (req, res, lanSecret, workerPort, vibeId, requestRemote, gatewayUrl = '', { generationTimeoutMs = 300_000 } = {}) => {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
  const authorization = String(req.headers.authorization || '');
  if (!authorization.startsWith('Bearer ')) return sendJson(res, 401, { error: '缺少 NovelAI API Key' });
  try {
    const body = JSON.parse((await readRequestBody(req, 64 * 1024)).toString('utf8'));
    const informationExtracted = Number(body.informationExtracted);
    const model = vibeBaseModel(body.model);
    if (!vibeModelKey(model) || !getNaiRuntime().modelCapabilities?.[model]?.supportsVibes) return sendJson(res, 400, { error: '当前模型不支持 Vibe 编码' });
    if (!Number.isFinite(informationExtracted) || informationExtracted < 0 || informationExtracted > 1) {
      return sendJson(res, 400, { error: '信息提取量必须在 0 到 1 之间' });
    }
    const asset = await requestWorkerJson(`/api/vibes/${encodeURIComponent(vibeId)}`, req, workerPort);
    const existing = asset.item?.encodings?.find(item => item.informationKnown !== false && !item.parameters?.mask && Number(item.informationExtracted) === informationExtracted && item.model === model);
    if (existing) return sendJson(res, 200, { item: asset.item, duplicate: true });

    const taskKey = `${vibeId}:${model}:${informationExtracted}`;
    const pendingRecovery = pendingVibeRecoveries.get(taskKey);
    if (pendingRecovery) {
      const stored = await commitVibeRecovery(pendingRecovery, req, workerPort);
      return sendJson(res, 200, { ...stored, recovered: true });
    }
    const jobKey = `${taskKey}:${keyHashFromAuthorization(authorization)}:${gatewayUrl}`;
    let task = vibeEncodingJobs.get(jobKey);
    if (!task) {
      task = (async () => {
        const original = await requestWorkerBuffer(`/api/vibes/${encodeURIComponent(vibeId)}/image`, req, workerPort);
        if (original.status >= 400 || !original.buffer.length) {
          const error = new Error('Vibe 原图不存在');
          error.status = original.status || 404;
          throw error;
        }
        const cost = getNaiRuntime().billing.vibeEncodingCost;
        const response = await requestRemote(gatewayUrl ? `${gatewayUrl}/ai/encode-vibe` : NAI_ENCODE_VIBE_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': authorization },
          body: JSON.stringify({ image: original.buffer.toString('base64'), information_extracted: informationExtracted, model }),
          signal: AbortSignal.timeout(generationTimeoutMs),
          ...(gatewayUrl ? { redirect: 'error' } : {}),
        });
        if (!response.ok) {
          const detail = await response.text();
          const error = new Error(gatewayUrl
            ? formatCustomGatewayFeatureError(response.status, detail, ' Vibe 编码', '/ai/encode-vibe', '网关编码失败')
            : response.status === 401 ? 'NovelAI API Key 无效'
              : response.status === 402 ? 'NovelAI Anlas 不足'
                : (extractGatewayErrorText(detail) || `NovelAI 编码失败 (${response.status})`));
          error.status = response.status;
          throw error;
        }
        const encoding = Buffer.from(await response.arrayBuffer());
        if (encoding.length < 64 || encoding.length > 12 * 1024 * 1024) {
          const error = new Error('NovelAI 返回的 Vibe 编码大小异常');
          error.status = 502;
          throw error;
        }
        const encodeKeyHash = createHash('sha256').update(authorization.slice(7)).digest('hex');
        let anlasBudget, anlasAccountingError;
        try {
          anlasBudget = await commitNaiAccounting(req, workerPort, { keyHash: encodeKeyHash, action: 'encoding',
            model, images: 0, cost, opusImages: 0 });
        } catch (cause) { anlasAccountingError = describeAccountingFailure('本地用量结算', cause); }
        // 已付费取得的编码必须继续保存，记账故障不能丢弃它并诱发再次编码。
        const anlasAccountingFailed = Boolean(anlasAccountingError);
        const recovery = { vibeId, model, informationExtracted, encodingBase64: encoding.toString('base64'), createdAt: Date.now() };
        try {
          const stored = await commitVibeRecovery(recovery, req, workerPort);
          return { ...stored, anlasBudget, ...(anlasAccountingFailed ? { anlasAccountingFailed: true, anlasAccountingError } : {}) };
        } catch (storageError) {
          await saveVibeRecovery(recovery);
          const error = new Error('付费编码已由电脑安全保留，但暂时无法写入资料库；请勿重新编码，重启项目后会自动恢复');
          error.status = 503;
          throw error;
        }
      })().finally(() => vibeEncodingJobs.delete(jobKey));
      vibeEncodingJobs.set(jobKey, task);
    }
    const stored = await task;
    return sendJson(res, 200, stored);
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return sendJson(res, Number(error.status) || (timedOut ? 504 : 502), {
      error: timedOut ? '电脑连接 NovelAI 编码服务超时，请检查电脑 VPN' : (error.message || 'Vibe 编码失败'),
      code: error.code,
    });
  }
};

/**
 * 官方独立放大器：取历史原图 → POST /ai/upscale（倍率由官方固定 4×）→ 原样返回 PNG。
 * 不做扩散重绘，输出保持原图色彩与宽高比；费用按源图面积由官方结算，这里只转发结果。
 */
export const handleNaiUpscaleRequest = async (req, res, lanSecret, workerPort, requestRemote, gatewayUrl = '', { generationTimeoutMs = 300_000 } = {}) => {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
  const authorization = String(req.headers.authorization || '');
  if (!authorization.startsWith('Bearer ')) return sendJson(res, 401, { error: '缺少 NovelAI API Key' });
  try {
    const body = JSON.parse((await readRequestBody(req, 8 * 1024)).toString('utf8'));
    const historyId = typeof body?.historyId === 'string' ? body.historyId.trim() : '';
    if (!historyId) return sendJson(res, 400, { error: '缺少要放大的历史图片' });
    const original = await requestWorkerBuffer(`/api/local-history/${encodeURIComponent(historyId)}/image`, req, workerPort);
    if (original.status >= 400 || !original.buffer.length) return sendJson(res, original.status || 404, { error: '原图不存在，无法放大' });
    if (original.buffer.length > MAX_UPSCALE_SOURCE_BYTES) return sendJson(res, 413, { error: '原图过大，无法放大' });
    const upscaleModel = gatewayUrl ? NAI_GATEWAY_UPSCALE_MODEL : NAI_UPSCALE_MODEL;
    const response = await requestRemote(gatewayUrl ? `${gatewayUrl}/ai/upscale` : NAI_UPSCALE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': authorization },
      body: JSON.stringify({ image: original.buffer.toString('base64'), model: upscaleModel, declared_blur_sigma: 0 }),
      signal: AbortSignal.timeout(generationTimeoutMs),
      ...(gatewayUrl ? { redirect: 'error' } : {}),
    });
    if (!response.ok) {
      const detail = await response.text();
      const message = gatewayUrl
        ? formatCustomGatewayFeatureError(response.status, detail, '独立放大', '/ai/upscale', '网关放大失败')
        : response.status === 401 ? 'NovelAI API Key 无效'
          : response.status === 402 ? 'NovelAI Anlas 不足'
            : response.status === 400 && /standalone upscaling/i.test(detail) ? '当前模型不支持独立放大，请改用 V5 系列'
              : (extractGatewayErrorText(detail) || `NovelAI 放大失败 (${response.status})`);
      return sendJson(res, response.status, { error: message });
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    // 官方返回的是 ZIP（内含 image_0.png），放大 2× 即像素面积 4×，与生成接口的打包方式一致。
    let output = buffer;
    if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(buffer);
      const entry = Object.keys(zip.files).find(name => /\.png$/i.test(name));
      if (!entry) return sendJson(res, 502, { error: 'NovelAI 返回的放大包内容异常' });
      output = await zip.file(entry).async('nodebuffer');
    }
    if (output.length < 1024 || output.length > MAX_UPSCALE_RESULT_BYTES) return sendJson(res, 502, { error: 'NovelAI 返回的放大结果大小异常' });
    res.writeHead(200, {
      'Content-Type': 'image/png', 'Content-Length': output.length,
      'Cache-Control': 'no-store', 'X-Nai-Upscale-Model': upscaleModel,
    });
    return res.end(output);
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return sendJson(res, Number(error.status) || (timedOut ? 504 : 502), {
      error: timedOut ? '电脑连接 NovelAI 放大服务超时，请检查电脑 VPN' : (error.message || 'NovelAI 放大失败'),
      code: error.code,
    });
  }
};

/**
 * 官方导演工具（Director Tools）：转发至 POST /ai/augment-image 并解包全部输出图
 * （如 bg-removal 会一次返回 Masked / Generated / Blend 三张 PNG）。
 */
export const handleNaiAugmentRequest = async (req, res, lanSecret, workerPort, requestRemote, gatewayUrl = '', { generationTimeoutMs = 300_000 } = {}) => {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
  const authorization = String(req.headers.authorization || '');
  if (!authorization.startsWith('Bearer ')) return sendJson(res, 401, { error: '缺少 NovelAI API Key' });
  try {
    const rawBody = await readRequestBody(req, MAX_AUGMENT_REQUEST_BYTES);
    const body = JSON.parse(rawBody.toString('utf8'));
    const reqType = typeof body?.req_type === 'string' ? body.req_type.trim() : '';
    if (!NAI_AUGMENT_REQ_TYPES.has(reqType)) return sendJson(res, 400, { error: '不支持的导演工具类型' });
    const width = Math.round(Number(body?.width));
    const height = Math.round(Number(body?.height));
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 64 || height < 64 || width > 4096 || height > 4096 || width * height > 4_194_304) {
      return sendJson(res, 400, { error: '图片尺寸超出官方导演工具支持范围（单边 64–4096，总像素 ≤ 4,194,304）' });
    }
    let imageBase64 = typeof body?.image === 'string' ? body.image.trim() : '';
    if (imageBase64.startsWith('data:')) {
      const comma = imageBase64.indexOf(',');
      imageBase64 = comma >= 0 ? imageBase64.slice(comma + 1) : '';
    }
    if (!imageBase64 && typeof body?.historyId === 'string' && body.historyId.trim()) {
      const original = await requestWorkerBuffer(`/api/local-history/${encodeURIComponent(body.historyId.trim())}/image`, req, workerPort);
      if (original.status >= 400 || !original.buffer.length) return sendJson(res, original.status || 404, { error: '原图不存在，无法处理' });
      if (original.buffer.length > MAX_UPSCALE_SOURCE_BYTES) return sendJson(res, 413, { error: '原图过大，无法处理' });
      imageBase64 = original.buffer.toString('base64');
    }
    if (!imageBase64) return sendJson(res, 400, { error: '缺少待处理的源图片' });

    const upstreamPayload = { req_type: reqType, width, height, image: imageBase64 };
    if (reqType === 'colorize' || reqType === 'emotion') {
      const defryNum = Number(body?.defry);
      upstreamPayload.defry = Number.isFinite(defryNum) ? Math.max(0, Math.min(5, Math.round(defryNum))) : 0;
      const promptText = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
      if (promptText || reqType === 'emotion') upstreamPayload.prompt = promptText;
    }

    const response = await requestRemote(gatewayUrl ? `${gatewayUrl}/ai/augment-image` : NAI_AUGMENT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': authorization },
      body: JSON.stringify(upstreamPayload),
      signal: AbortSignal.timeout(generationTimeoutMs),
      ...(gatewayUrl ? { redirect: 'error' } : {}),
    });
    if (!response.ok) {
      const detail = await response.text();
      const message = gatewayUrl
        ? formatCustomGatewayFeatureError(response.status, detail, '导演工具', '/ai/augment-image', '网关导演工具请求失败')
        : response.status === 401 ? 'NovelAI API Key 无效'
          : response.status === 402 ? 'NovelAI Anlas 不足'
            : response.status === 429 ? 'NovelAI 请求过于频繁，请稍后重试'
              : (extractGatewayErrorText(detail) || `NovelAI 导演工具处理失败 (${response.status})`);
      return sendJson(res, response.status, { error: message });
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    const images = [];
    if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(buffer);
      const entries = Object.keys(zip.files)
        .filter(name => !zip.files[name].dir && /\.(?:png|webp|jpe?g)$/i.test(name))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (!entries.length) return sendJson(res, 502, { error: 'NovelAI 返回的结果包内无有效图片' });
      for (const name of entries.slice(0, 6)) {
        const bytes = await zip.file(name).async('nodebuffer');
        if (!bytes.length || bytes.length > MAX_AUGMENT_RESULT_BYTES) continue;
        const mimeType = /\.webp$/i.test(name) ? 'image/webp' : /\.jpe?g$/i.test(name) ? 'image/jpeg' : 'image/png';
        images.push({ name, mimeType, dataUrl: `data:${mimeType};base64,${bytes.toString('base64')}` });
      }
    } else if (buffer.length >= 128 && buffer.length <= MAX_AUGMENT_RESULT_BYTES) {
      const mimeType = sniffBinaryImageMime(buffer) || 'image/png';
      images.push({ name: 'image_0.png', mimeType, dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}` });
    }
    if (!images.length) return sendJson(res, 502, { error: 'NovelAI 未返回有效的处理结果' });

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ reqType, width, height, images }));
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return sendJson(res, Number(error.status) || (timedOut ? 504 : 502), {
      error: timedOut ? '电脑连接 NovelAI 导演工具超时，请检查电脑 VPN' : (error.message || 'NovelAI 导演工具处理失败'),
      code: error.code,
    });
  }
};

const stChatu8HistoryImageId = source => /^\/api\/integrations\/st-chatu8\/history\/([a-f0-9]{64})\/image$/i.exec(source)?.[1];
const stBaiBaiHistoryImageId = source => /^\/api\/integrations\/st-baibai\/history\/([a-f0-9]{64})\/image$/i.exec(source)?.[1];

export const getValidatedSource = value => {  const source = String(value || '');
  if (!source || source.length > SOURCE_LIMIT || /[\r\n]/.test(source)) throw new Error('Invalid image source');
  if (source.startsWith('/api/artist-samples/')) { validateArtistSampleSource(source); return { type: 'artist-sample', source }; }
  if (source.startsWith('/api/assets/')) return { type: 'local', source };
  if (/^\/api\/local-history\/recycle-bin\//.test(source)) {
    // 回收站仅开放只读原图；拒绝多次编码、路径穿越及其它管理端点。
    const path = source.split('?')[0];
    let decoded;
    try { decoded = decodeURIComponent(path); } catch { throw new Error('Unsupported image source'); }
    if (!/^\/api\/local-history\/recycle-bin\/[^/%\\\u0000-\u001f]+\/image$/.test(decoded)
      || decoded.split('/').some(part => part === '.' || part === '..')) throw new Error('Unsupported image source');
    return { type: 'local', source };
  }
  if (/^\/api\/(?:local-history\/[^/]+\/image|inspirations\/[^/]+\/image|vibes\/[^/]+\/(?:image|thumbnail)|character-references\/[^/]+\/(?:image|thumbnail))(?:\?.*)?$/.test(source)) return { type: 'local', source };
  const externalId = stChatu8HistoryImageId(source);
  if (externalId) return { type: 'st-chatu8-history', source, externalId: externalId.toLowerCase() };
  const baiBaiExternalId = stBaiBaiHistoryImageId(source);
  if (baiBaiExternalId) return { type: 'st-baibai-history', source, externalId: baiBaiExternalId.toLowerCase() };
  let url;
  try { url = new URL(source); } catch { throw new Error('Unsupported image source'); }
  const host = url.hostname.toLowerCase();
  // i.pximg.net 只在本机 media gateway 白名单内，worker 的 MEDIA_REMOTE_HOSTS 不包含它。
  if (url.protocol !== 'https:' || (url.port && url.port !== '443') || !(ALLOWED_REMOTE_HOSTS.has(host) || host === PIXIV_IMAGE_HOST)) throw new Error('Remote image host is not allowed');
  return { type: 'remote', source: url.toString() };
};

const createTimeoutError = (message = 'The operation was aborted due to timeout') =>
  Object.assign(new Error(message), { name: 'TimeoutError' });

/**
 * 仅对“等待首字节响应头”计时；一旦拿到响应头即撤掉首字节超时，
 * 避免慢网下载大图过程中被总时长半路掐断。
 */
const fetchWithHeaderTimeout = async (fetchFn, url, options, { headerTimeoutMs, signal } = {}) => {
  if (!headerTimeoutMs || headerTimeoutMs <= 0) {
    return fetchFn(url, { ...options, ...(signal ? { signal } : {}) });
  }
  const headerController = new AbortController();
  const timer = setTimeout(() => headerController.abort(createTimeoutError()), headerTimeoutMs);
  const combinedSignal = signal ? AbortSignal.any([signal, headerController.signal]) : headerController.signal;
  try {
    return await fetchFn(url, { ...options, signal: combinedSignal });
  } catch (error) {
    if (headerController.signal.aborted && !signal?.aborted) {
      throw createTimeoutError();
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

const readLimitedResponse = async (response, limit = INPUT_LIMIT, { signal, idleTimeoutMs = 20_000 } = {}) => {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > limit) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error('Image is too large'), { status: 413 });
  }
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      signal?.throwIfAborted?.();
      let timer = null;
      let onAbort = null;
      const readPromise = reader.read();
      const { value, done } = await (idleTimeoutMs > 0 || signal
        ? new Promise((resolve, reject) => {
          let settled = false;
          const finish = (fn, arg) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            if (onAbort) signal?.removeEventListener('abort', onAbort);
            fn(arg);
          };
          if (idleTimeoutMs > 0) {
            timer = setTimeout(() => {
              void reader.cancel().catch(() => {});
              finish(reject, createTimeoutError('Response body stalled'));
            }, idleTimeoutMs);
          }
          if (signal) {
            onAbort = () => {
              void reader.cancel().catch(() => {});
              finish(reject, signal.reason ?? new DOMException('Aborted', 'AbortError'));
            };
            if (signal.aborted) { onAbort(); return; }
            signal.addEventListener('abort', onAbort, { once: true });
          }
          readPromise.then(res => finish(resolve, res), err => finish(reject, err));
        })
        : readPromise);
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw Object.assign(new Error('Image is too large'), { status: 413 });
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks, size);
};

const requestWorkerBuffer = (source, req, workerPort, signal) => new Promise((resolve, reject) => {
  const upstream = httpRequest({
    signal, hostname: '127.0.0.1', agent: workerLoopbackAgent,
    port: workerPort,
    path: source,
    method: 'GET',
    headers: {
      accept: 'image/*',
      cookie: req.headers.cookie || '',
      host: getForwardHost(req),
      'user-agent': req.headers['user-agent'] || 'NAI-Atelier-MediaGateway',
      'x-forwarded-for': normalizeIp(req.socket.remoteAddress),
      'x-nai-client-ip': normalizeIp(req.socket.remoteAddress),
    },
  }, async upstreamRes => {
    if ((upstreamRes.statusCode || 500) >= 400) {
      upstreamRes.resume();
      resolve({ status: upstreamRes.statusCode || 500, headers: upstreamRes.headers, buffer: Buffer.alloc(0) });
      return;
    }
    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of upstreamRes) {
        size += chunk.length;
        if (size > IMPORTED_IMAGE_MAX_BYTES) throw Object.assign(new Error('Image is too large'), { status: 413 });
        chunks.push(chunk);
      }
      resolve({ status: upstreamRes.statusCode || 200, headers: upstreamRes.headers, buffer: Buffer.concat(chunks, size) });
    } catch (error) {
      upstreamRes.destroy();
      reject(error);
    }
  });
  upstream.setTimeout(20_000, () => upstream.destroy(new Error('Image request timed out')));
  upstream.on('error', reject);
  upstream.end();
});

const readLanStChatu8HistoryImage = (req, lanSecret, bridge, externalId, options) => {
  if (!hasValidLanCookie(req, lanSecret)) throw Object.assign(new Error('需要局域网访问密码'), { status: 401, code: 'LAN_ACCESS_REQUIRED' });
  return bridge.readHistoryImage(externalId, options);
};

export const requestAgentProjectImage = async (source, maxBytes, { req, workerPort, lanSecret, stChatu8Bridge, stBaiBaiBridge, signal }) => {
  signal?.throwIfAborted();
  const limit = Math.min(maxBytes, INPUT_LIMIT);
  let buffer, header;
  const externalId = stChatu8HistoryImageId(source);
  const baiBaiExternalId = stBaiBaiHistoryImageId(source);
  if (externalId || baiBaiExternalId) {
    // 同源酒馆原图属于网关而不是 Worker；只读同步索引对应的原文件。
    try {
      const bridge = externalId ? stChatu8Bridge : stBaiBaiBridge;
      if (!bridge) throw Object.assign(new Error('读取项目图片失败'), { status: 404 });
      ({ buffer, contentType: header } = await readLanStChatu8HistoryImage(req, lanSecret, bridge, (externalId || baiBaiExternalId).toLowerCase(), { maxBytes: limit, signal }));
    } catch (error) {
      signal?.throwIfAborted();
      if (error?.status === 401 || error?.status === 413) throw error;
      throw Object.assign(new Error('读取项目图片失败'), { status: Number(error?.status) || 404 });
    }
  } else {
    const result = await requestWorkerBuffer(source, req, workerPort, signal);
    if (result.status >= 400) throw Object.assign(new Error('读取项目图片失败'), { status: result.status });
    buffer = result.buffer;
    header = result.headers['content-type'];
  }
  signal?.throwIfAborted();
  if (buffer.length > limit) throw Object.assign(new Error('图片过大，无法交给当前模型识别'), { status: 413 });
  const mimeType = (Array.isArray(header) ? header[0] : header || 'image/png').split(';')[0].trim();
  if (!/^image\/(?:png|jpeg|webp|gif)$/i.test(mimeType)) throw new Error('历史文件不是支持的图片格式');
  return { buffer, mimeType };
};

/** 上游偶发把真图标成 octet-stream；按文件头识别常见图片 MIME，认不出则仍拒绝。 */
export const sniffImageMime = buffer => {
  if (!buffer || buffer.length < 12) return '';
  const head = (start, end) => buffer.toString('latin1', start, end);
  if (head(0, 4) === 'RIFF' && head(8, 12) === 'WEBP') return 'image/webp';
  if (buffer[0] === 0x89 && head(1, 4) === 'PNG') return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (head(0, 3) === 'GIF') return 'image/gif';
  if (head(0, 2) === 'BM') return 'image/bmp';
  if (head(4, 8) === 'ftyp') {
    const brand = head(8, 12);
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) return 'image/heic';
  }
  return '';
};

const RETRYABLE_REMOTE_IMAGE_STATUS = new Set([429, 502, 503, 504]);
const NON_RETRYABLE_REMOTE_IMAGE_ERROR = /not allowed|Invalid image redirect|Too many image redirects|not an image|too large/i;
const CIRCUIT_BREAKER_FAILURE_STATUS = new Set([502, 503, 504]);

/**
 * 外部图床两级熔断器：
 * 1) 单 URL 冷却：个别坏图超时或 502/503/504 后立即记入冷却（默认 5 分钟），后续秒跳过且不误伤同域其他正常图片；
 * 2) 主机级熔断：同一主机连续多次（默认 5 次）不同请求超时或 502/503/504 时进入短暂冷却（15 秒），
 *    防止整站失联拖死本地 HTTP/1.1 并发连接池。
 */
export const createRemoteHostCircuitBreaker = ({
  failureThreshold = 5,
  cooldownMs = 15_000,
  urlCooldownMs = 60_000,
  maxUrlEntries = 512,
  now = () => Date.now(),
} = {}) => {
  const hosts = new Map();
  const failedUrls = new Map();
  const normalizeHost = value => String(value || '').trim().toLowerCase();
  const normalizeUrl = value => String(value || '').trim();

  const pruneFailedUrls = currentTime => {
    for (const [key, until] of failedUrls) {
      if (until <= currentTime) failedUrls.delete(key);
    }
    while (failedUrls.size > maxUrlEntries) {
      const oldest = failedUrls.keys().next().value;
      if (oldest === undefined) break;
      failedUrls.delete(oldest);
    }
  };

  return {
    acquire(rawHost, rawUrl = '') {
      const host = normalizeHost(rawHost);
      const urlKey = normalizeUrl(rawUrl);
      const currentTime = now();
      if (urlKey) {
        const urlUntil = failedUrls.get(urlKey) || 0;
        if (urlUntil > currentTime) {
          return { allowed: false, scope: 'url', probe: false, retryAfterMs: Math.max(1000, urlUntil - currentTime) };
        }
        if (urlUntil > 0) failedUrls.delete(urlKey);
      }
      if (!host) return { allowed: true, scope: null, probe: false, retryAfterMs: 0 };
      const entry = hosts.get(host);
      if (!entry || entry.openUntil <= 0) return { allowed: true, scope: null, probe: false, retryAfterMs: 0 };
      if (currentTime < entry.openUntil) {
        return { allowed: false, scope: 'host', probe: false, retryAfterMs: Math.max(1000, entry.openUntil - currentTime) };
      }
      // 冷却到期后仅放行单个探针请求，防止并发惊群再次堵死连接池。
      if (entry.probing) {
        return { allowed: false, scope: 'host', probe: false, retryAfterMs: 3000 };
      }
      entry.probing = true;
      return { allowed: true, scope: null, probe: true, retryAfterMs: 0 };
    },
    recordSuccess(rawHost, rawUrl = '') {
      const host = normalizeHost(rawHost);
      const urlKey = normalizeUrl(rawUrl);
      if (host) hosts.delete(host);
      if (urlKey) failedUrls.delete(urlKey);
    },
    recordFailure(rawHost, rawUrl = '') {
      const host = normalizeHost(rawHost);
      const urlKey = normalizeUrl(rawUrl);
      const currentTime = now();
      if (urlKey && urlCooldownMs > 0) {
        failedUrls.set(urlKey, currentTime + urlCooldownMs);
        if (failedUrls.size > maxUrlEntries) pruneFailedUrls(currentTime);
      }
      if (!host) return;
      const entry = hosts.get(host) || { failures: 0, openUntil: 0, probing: false };
      entry.probing = false;
      entry.failures += 1;
      if (entry.failures >= failureThreshold) {
        entry.openUntil = currentTime + cooldownMs;
      }
      hosts.set(host, entry);
    },
    releaseProbe(rawHost) {
      const host = normalizeHost(rawHost);
      const entry = host ? hosts.get(host) : null;
      if (entry) entry.probing = false;
    },
    isOpen(rawHost, rawUrl = '') {
      const currentTime = now();
      const urlKey = normalizeUrl(rawUrl);
      if (urlKey && (failedUrls.get(urlKey) || 0) > currentTime) return true;
      const host = normalizeHost(rawHost);
      const entry = host ? hosts.get(host) : null;
      return Boolean(entry && entry.openUntil > currentTime);
    },
  };
};

const isTimeoutLikeError = error =>
  error?.name === 'TimeoutError'
  || error?.code === 'ETIMEDOUT'
  || error?.cause?.code === 'ETIMEDOUT'
  || error?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT'
  || error?.cause?.code === 'UND_ERR_HEADERS_TIMEOUT';

const parseRetryAfterMs = (headerValue, fallbackMs) => {
  if (!headerValue) return fallbackMs;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(1500, Math.max(100, Math.round(seconds * 1000)));
  }
  return fallbackMs;
};

const fetchRemoteBufferOnce = async (source, remoteFetch, curlFetch, signal) => {
  let current = source;
  for (let redirects = 0; redirects < 4; redirects++) {
    signal?.throwIfAborted?.();
    const url = new URL(current);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || (url.port && url.port !== '443') || !(ALLOWED_REMOTE_HOSTS.has(host) || host === PIXIV_IMAGE_HOST)) throw new Error('Remote image redirect is not allowed');
    const headers = { accept: 'image/*', 'user-agent': 'NAI-Atelier-MediaGateway/1.0' };
    // Pixiv 图片必须携带官方 Referer，否则上游返回 403。
    if (host === PIXIV_IMAGE_HOST) headers.referer = PIXIV_REFERER;
    // AITag 图床开启了严格 Referer 防盗链校验（无 Referer 或非浏览器 UA 返回 403）。
    const isAitagHost = host === AITAG_IMAGE_HOST || host === 'aitag.win';
    if (isAitagHost) {
      headers.referer = AITAG_REFERER;
      headers['user-agent'] = AITAG_BROWSER_HEADERS['user-agent'];
    }
    const headerTimeoutMs = host === PIXIV_IMAGE_HOST ? 90_000 : isAitagHost ? 15_000 : 20_000;
    const bodyIdleTimeoutMs = host === PIXIV_IMAGE_HOST ? 30_000 : 20_000;
    let response = await fetchWithHeaderTimeout(remoteFetch, url, {
      redirect: 'manual',
      headers,
    }, { headerTimeoutMs, signal });
    // AITag 图床偶发拦截 Node TLS 指纹返回 403：回退 curl 浏览器指纹通道，正常 200 零开销。
    if (isAitagHost && response.status === 403 && typeof curlFetch === 'function') {
      try {
        response = await curlFetch(url, 'image', signal);
      } catch (curlError) {
        if (signal?.aborted || curlError?.name === 'AbortError') throw curlError;
        // curl 不可用或失败时保留原 403 响应。
      }
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Invalid image redirect');
      current = new URL(location, url).toString();
      continue;
    }
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    if (!response.ok) {
      return {
        status: response.status,
        headers: { 'content-type': contentType },
        buffer: Buffer.alloc(0),
        retryAfter: response.headers.get('retry-after'),
      };
    }
    const buffer = await readLimitedResponse(response, host === PIXIV_IMAGE_HOST ? IMPORTED_IMAGE_MAX_BYTES : INPUT_LIMIT, {
      signal,
      idleTimeoutMs: bodyIdleTimeoutMs,
    });
    const mediaType = contentType.toLowerCase().split(';')[0].trim();
    const resolvedType = mediaType.startsWith('image/') ? mediaType : sniffImageMime(buffer);
    if (!resolvedType) throw new Error('Remote response is not an image');
    return { status: response.status, headers: { 'content-type': resolvedType }, buffer };
  }
  throw new Error('Too many image redirects');
};

export const requestRemoteBuffer = async (source, remoteFetch = fetch, options = {}) => {
  const curlFetch = options.curlFetch === undefined ? requestAitagWithCurl : options.curlFetch;
  const retryDelaysMs = Array.isArray(options.retryDelaysMs) ? options.retryDelaysMs : [300, 900];
  const signal = options.signal;
  const circuitBreaker = options.circuitBreaker || null;
  const bypassCircuit = options.bypassCircuit === true;
  let initialHost = '';
  try { initialHost = new URL(source).hostname.toLowerCase(); } catch { /* 留待后续校验 */ }

  let lease = null;
  if (circuitBreaker && initialHost && !bypassCircuit) {
    lease = circuitBreaker.acquire(initialHost, source);
    if (!lease.allowed) {
      return {
        status: 503,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'retry-after': String(Math.ceil(lease.retryAfterMs / 1000)),
          'x-nai-circuit': lease.scope || 'host',
        },
        buffer: Buffer.alloc(0),
      };
    }
  }

  let settled = false;
  let lastResult = null;
  let lastError = null;

  try {
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      signal?.throwIfAborted?.();
      try {
        const result = await fetchRemoteBufferOnce(source, remoteFetch, curlFetch, signal);
        if (!RETRYABLE_REMOTE_IMAGE_STATUS.has(result.status) || attempt === retryDelaysMs.length) {
          const { retryAfter: _retryAfter, ...clean } = result;
          if (circuitBreaker && initialHost) {
            if (CIRCUIT_BREAKER_FAILURE_STATUS.has(clean.status)) circuitBreaker.recordFailure(initialHost, source);
            else circuitBreaker.recordSuccess(initialHost, source);
            settled = true;
          }
          return clean;
        }
        lastResult = result;
        const waitMs = parseRetryAfterMs(result.retryAfter, retryDelaysMs[attempt]);
        if (waitMs > 0) await new Promise((resolve, reject) => {
          const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, waitMs);
          const onAbort = () => { clearTimeout(timer); reject(signal.reason ?? new DOMException('Aborted', 'AbortError')); };
          if (signal?.aborted) onAbort();
          else signal?.addEventListener('abort', onAbort, { once: true });
        });
      } catch (error) {
        const isClientAbort = Boolean(signal?.aborted || error?.name === 'AbortError');
        const isTimeout = isTimeoutLikeError(error);
        // 超时说明目标图床已无响应，立即止损不重试，避免单张死图占住连接池数十秒。
        if (isClientAbort || isTimeout || NON_RETRYABLE_REMOTE_IMAGE_ERROR.test(error?.message || '') || attempt === retryDelaysMs.length) {
          if (circuitBreaker && initialHost && !isClientAbort) {
            circuitBreaker.recordFailure(initialHost, source);
            settled = true;
          }
          throw error;
        }
        lastError = error;
        const waitMs = retryDelaysMs[attempt];
        if (waitMs > 0) await new Promise((resolve, reject) => {
          const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, waitMs);
          const onAbort = () => { clearTimeout(timer); reject(signal.reason ?? new DOMException('Aborted', 'AbortError')); };
          if (signal?.aborted) onAbort();
          else signal?.addEventListener('abort', onAbort, { once: true });
        });
      }
    }

    if (lastResult) {
      const { retryAfter: _retryAfter, ...clean } = lastResult;
      if (circuitBreaker && initialHost) {
        if (CIRCUIT_BREAKER_FAILURE_STATUS.has(clean.status)) circuitBreaker.recordFailure(initialHost, source);
        else circuitBreaker.recordSuccess(initialHost, source);
        settled = true;
      }
      return clean;
    }
    throw lastError || new Error('Remote image fetch failed');
  } finally {
    if (circuitBreaker && initialHost && lease?.probe && !settled) {
      circuitBreaker.releaseProbe(initialHost);
    }
  }
};

const requestAitagWithCurl = async (target, targetType, signal) => {
  const tempDirectory = await mkdtemp(join(tmpdir(), 'nai-aitag-'));
  const outputPath = join(tempDirectory, 'response.bin');
  const accept = targetType === 'json'
    ? AITAG_BROWSER_HEADERS.accept
    : 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8';

  try {
    const command = process.platform === 'win32' ? 'curl.exe' : 'curl';
    const { stdout } = await execFile(command, [
      '--silent',
      '--show-error',
      '--connect-timeout', targetType === 'image' ? '10' : '10',
      '--max-time', targetType === 'image' ? '30' : '25',
      '--max-filesize', String(INPUT_LIMIT),
      '--proto', '=https',
      '--output', outputPath,
      '--write-out', '%{http_code}\n%{content_type}',
      '--header', `Accept: ${accept}`,
      '--header', `Referer: ${AITAG_BROWSER_HEADERS.referer}`,
      '--header', `User-Agent: ${AITAG_BROWSER_HEADERS['user-agent']}`,
      target.toString(),
    ], { windowsHide: true, timeout: targetType === 'image' ? 35_000 : 30_000, maxBuffer: 64 * 1024, signal });
    const [statusText, contentType = ''] = String(stdout).trim().split(/\r?\n/, 2);
    const status = Number(statusText);
    if (!Number.isInteger(status) || status < 100 || status > 599) throw new Error('AITag curl returned an invalid status');
    const body = await readFile(outputPath);
    if (body.length > INPUT_LIMIT) throw new Error('AITag response is too large');
    return new Response(body, {
      status,
      headers: {
        'content-type': contentType || (targetType === 'json' ? 'application/json' : 'application/octet-stream'),
        'content-length': String(body.length),
      },
    });
  } finally {
    await unlink(outputPath).catch(() => {});
    await rmdir(tempDirectory).catch(() => {});
  }
};

export const fetchAitagRemoteResponse = async (target, targetType, remoteFetch, curlFetch = requestAitagWithCurl, signal = undefined) => {
  const headers = {
    ...AITAG_BROWSER_HEADERS,
    accept: targetType === 'json'
      ? AITAG_BROWSER_HEADERS.accept
      : 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  };

  if (targetType === 'json') {
    try {
      return await curlFetch(target, targetType, signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      return fetchWithHeaderTimeout(remoteFetch, target, { redirect: 'manual', headers }, { headerTimeoutMs: 20_000, signal });
    }
  }

  const response = await fetchWithHeaderTimeout(remoteFetch, target, { redirect: 'manual', headers }, { headerTimeoutMs: 15_000, signal });
  if (response.status !== 403) return response;
  return curlFetch(target, targetType, signal);
};

const handleAitagRemoteRequest = async (req, res, url, lanSecret, remoteFetch, circuitBreaker = null) => {
  const suppliedSecret = String(req.headers['x-nai-internal-secret'] || '');
  const expected = Buffer.from(lanSecret);
  const supplied = Buffer.from(suppliedSecret);
  if (!isLoopbackIp(req.socket.remoteAddress) || !lanSecret || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return sendJson(res, 404, { error: 'Not found' });
  }
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });

  let host = '';
  let targetUrl = '';
  let lease = null;
  let settled = false;
  const controller = new AbortController();
  const onClose = () => { if (!res.writableFinished) controller.abort(); };
  res.once?.('close', onClose);
  try {
    const target = new URL(url.searchParams.get('url') || '');
    targetUrl = target.toString();
    const targetType = classifyAitagRemoteTarget(targetUrl);
    if (!targetType) return sendJson(res, 400, { error: 'Invalid AITag target' });
    const isJsonApi = targetType === 'json';
    const isImage = targetType === 'image';
    host = target.hostname.toLowerCase();
    if (isImage && circuitBreaker) {
      lease = circuitBreaker.acquire(host, targetUrl);
      if (!lease.allowed) {
        res.setHeader('X-Nai-Circuit', lease.scope || 'host');
        return sendJson(res, 503, { error: 'AITag 图片暂时不可用，已快速跳过保护本地服务', scope: lease.scope || 'host', retryAfterMs: lease.retryAfterMs });
      }
    }
    const response = await fetchAitagRemoteResponse(target, targetType, remoteFetch, requestAitagWithCurl, controller.signal);
    const contentType = response.headers.get('content-type') || '';
    const body = await readLimitedResponse(response, INPUT_LIMIT, { signal: controller.signal, idleTimeoutMs: 20_000 });
    if (isJsonApi && body.length > 16 * 1024 * 1024) return sendJson(res, 502, { error: 'AITag response is too large' });
    if (isJsonApi && !contentType.toLowerCase().includes('json')) return sendJson(res, 502, { error: 'AITag returned a non-JSON response' });
    if (isImage && !contentType.toLowerCase().startsWith('image/')) {
      if (circuitBreaker) {
        if (CIRCUIT_BREAKER_FAILURE_STATUS.has(response.status)) circuitBreaker.recordFailure(host, targetUrl);
        settled = true;
      }
      return sendJson(res, 502, { error: 'AITag returned a non-image response' });
    }
    if (isImage && circuitBreaker) {
      if (CIRCUIT_BREAKER_FAILURE_STATUS.has(response.status)) circuitBreaker.recordFailure(host, targetUrl);
      else circuitBreaker.recordSuccess(host, targetUrl);
      settled = true;
    }
    if (controller.signal.aborted || res.destroyed) return;
    res.writeHead(response.status, {
      'Content-Type': contentType,
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(body);
  } catch (error) {
    const clientAborted = controller.signal.aborted;
    if (circuitBreaker && host && lease !== null && !clientAborted) {
      circuitBreaker.recordFailure(host, targetUrl);
      settled = true;
    }
    if (clientAborted || res.destroyed || res.writableEnded) return;
    return sendJson(res, isTimeoutLikeError(error) || error?.name === 'AbortError' ? 504 : 502, {
      error: `电脑无法连接 AITag：${error?.cause?.message || error?.message || '未知错误'}`,
    });
  } finally {
    res.removeListener?.('close', onClose);
    if (circuitBreaker && host && lease?.probe && !settled) {
      circuitBreaker.releaseProbe(host);
    }
  }
};

export const handleDanbooruRemoteRequest = async (req, res, url, lanSecret, remoteFetch, responseCache, limiter, diskCache) => {
  const suppliedSecret = String(req.headers['x-nai-internal-secret'] || '');
  const expected = Buffer.from(lanSecret);
  const supplied = Buffer.from(suppliedSecret);
  if (!isLoopbackIp(req.socket.remoteAddress) || !lanSecret || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return sendJson(res, 404, { error: 'Not found' });
  }
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });

  try {
    const target = new URL(url.searchParams.get('url') || '');
    if (!classifyDanbooruRemoteTarget(target.toString())) return sendJson(res, 400, { error: 'Invalid Danbooru target' });
    const controller = new AbortController();
    const onClose = () => { if (!res.writableFinished) controller.abort(); };
    res.once?.('close', onClose);
    const ttl = danbooruResponseTtl(target);
    const load = async signal => {
      const cached = ttl >= 3600_000 ? await diskCache?.get(target.toString()) : null;
      signal?.throwIfAborted();
      if (cached) return cached;
      const fetchRemote = async () => {
        const response = await remoteFetch(target, {
          redirect: 'manual',
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
          headers: {
            accept: 'application/json',
            'user-agent': 'NAI-Atelier/0.5 (+local personal use)',
          },
        });
        const contentType = response.headers.get('content-type') || '';
        // 响应头足以识别验证／拒绝／限流，先暂停队列，再读取响应体。
        let failure = createDanbooruResponseFailure(response.status, response.headers, '');
        const blocked = limiter?.observe(response.status, response.headers.get('retry-after'), failure);
        if (blocked) {
          await response.body?.cancel().catch(() => {});
          throw blocked;
        }
        const body = await readLimitedResponse(response);
        if (body.length > 16 * 1024 * 1024) throw new Error('Danbooru response is too large');
        failure = createDanbooruResponseFailure(response.status, response.headers, body.toString('utf8'));
        if (failure) throw Object.assign(new Error(failure.error), failure);
        const result = { status: response.status, contentType, body };
        if (!signal?.aborted) await diskCache?.set(target.toString(), result, ttl);
        return result;
      };
      return limiter ? limiter.run(fetchRemote, signal, req.headers['x-nai-danbooru-prefetch'] === '1' ? 1 : 0, target.pathname.includes('/popular')) : fetchRemote();
    };
    let result;
    try { result = responseCache ? await responseCache.get(target.toString(), load, ttl, controller.signal) : await load(controller.signal); }
    finally { res.removeListener?.('close', onClose); }
    if (res.destroyed) return;
    res.writeHead(result.status, {
      'Content-Type': result.contentType,
      'Content-Length': result.body.length,
      'Cache-Control': 'private, max-age=120',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(result.body);
  } catch (error) {
    if (res.destroyed) return;
    const failure = error?.status && error?.code ? { ...error, error: error.message } : createDanbooruNetworkFailure(error);
    const { status, error: message, code, causeCode, upstreamStatus, retryAfter } = failure;
    if (retryAfter) res.setHeader?.('Retry-After', String(retryAfter));
    return sendJson(res, status, { error: message, code, causeCode, upstreamStatus, retryAfter });
  }
};

export const handlePixivGalleryRequest = createPixivGalleryHandler({
  sendJson,
  readRequestBody,
  isPixivConnectionMutationAllowed,
});

const gzipAsync = promisify(nodeGzip);
const COMPRESSIBLE_STATIC_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt']);
const JSON_GZIP_MIN_BYTES = 4096;
const acceptsGzip = req => /\bgzip\b/i.test(String(req.headers?.['accept-encoding'] || ''));
const mergeVaryAcceptEncoding = existing => {
  const value = String(existing || '').trim();
  if (!value) return 'Accept-Encoding';
  return /\baccept-encoding\b/i.test(value) ? value : `${value}, Accept-Encoding`;
};

/** 匹配弱 ETag（W/"..."）与逗号分隔的 If-None-Match 列表，与 Worker 侧规则一致。 */
export const matchesIfNoneMatch = (headerValue, etag) => {
  if (!headerValue || !etag) return false;
  const target = String(etag).trim().replace(/^W\//i, '');
  return String(headerValue).split(',').some(part => {
    const candidate = part.trim();
    return candidate === '*' || candidate.replace(/^W\//i, '') === target;
  });
};

export const proxyRequest = (req, res, workerPort, extraHeaders = {}, { headerTimeoutMs } = {}) => new Promise(done => {
  const headers = { ...req.headers };
  headers.host = getForwardHost(req);
  // The Worker uses this address for the LAN PIN rate limit.  Never retain a
  // client supplied forwarding chain here: otherwise a LAN client can change
  // X-Forwarded-For on every attempt and bypass the PIN lockout.
  headers['x-forwarded-for'] = normalizeIp(req.socket.remoteAddress);
  headers['x-nai-client-ip'] = normalizeIp(req.socket.remoteAddress);
  const reqPath = String(req.url || '').split('?')[0];
  const isReadMethod = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  const isCompressibleMethod = req.method === 'GET' || req.method === 'POST';
  // 首字节响应头超时：防止复用陈旧 keep-alive 套接字或本地 Worker 偶发僵死导致浏览器永久悬空；
  // 收到上游响应头后立即解除，不干扰大文件下载或长响应流。
  const effectiveHeaderTimeoutMs = headerTimeoutMs ?? (reqPath === '/api/lan/status' ? 6_000 : isReadMethod ? 60_000 : 120_000);
  const upstream = httpRequest({ hostname: '127.0.0.1', port: workerPort, path: req.url, method: req.method, headers, agent: workerLoopbackAgent }, upstreamRes => {
    upstream.setTimeout(0);
    const responseHeaders = { ...upstreamRes.headers };
    // Node 将上游头名转为小写；覆盖时同样规范化，避免生成重复的 CORS 响应头。
    for (const [name, value] of Object.entries(extraHeaders)) responseHeaders[name.toLowerCase()] = value;
    const contentType = String(responseHeaders['content-type'] || '').toLowerCase();
    const rawContentLength = responseHeaders['content-length'];
    const parsedContentLength = rawContentLength !== undefined && rawContentLength !== '' ? Number(rawContentLength) : NaN;
    const hasContentLength = Number.isFinite(parsedContentLength) && parsedContentLength >= 0;
    const canCompressJson = isCompressibleMethod
      && (upstreamRes.statusCode || 502) === 200
      && acceptsGzip(req)
      && !responseHeaders['content-encoding']
      && contentType.includes('application/json')
      && !contentType.includes('event-stream')
      && !contentType.includes('ndjson');
    const pipeGzipped = (initialChunks = []) => {
      delete responseHeaders['content-length'];
      responseHeaders['content-encoding'] = 'gzip';
      responseHeaders.vary = mergeVaryAcceptEncoding(responseHeaders.vary);
      if (res.destroyed) {
        upstreamRes.resume();
        return;
      }
      res.writeHead(200, responseHeaders);
      const gz = createGzip({ level: 4 });
      gz.pipe(res);
      for (const chunk of initialChunks) gz.write(chunk);
      upstreamRes.pipe(gz);
      res.once('close', () => {
        if (!res.writableFinished) {
          upstreamRes.unpipe(gz);
          gz.destroy();
        }
      });
    };
    if (canCompressJson && hasContentLength && parsedContentLength >= JSON_GZIP_MIN_BYTES) {
      pipeGzipped();
    } else if (canCompressJson && !hasContentLength) {
      // Worker 省略 Content-Length 时先缓冲至阈值：达到 4KB 立即切 gzip 流，小响应原样直发。
      const initialChunks = [];
      let initialBytes = 0;
      let decided = false;
      const cleanup = () => {
        upstreamRes.removeListener('data', onData);
        upstreamRes.removeListener('end', onEnd);
        upstreamRes.removeListener('error', onError);
      };
      const onData = chunk => {
        if (decided) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        initialChunks.push(buf);
        initialBytes += buf.length;
        if (initialBytes >= JSON_GZIP_MIN_BYTES) {
          decided = true;
          cleanup();
          pipeGzipped(initialChunks);
        }
      };
      const onEnd = () => {
        if (decided) return;
        decided = true;
        cleanup();
        if (res.destroyed) return;
        const payload = initialChunks.length === 1 ? initialChunks[0] : Buffer.concat(initialChunks, initialBytes);
        delete responseHeaders['transfer-encoding'];
        responseHeaders['content-length'] = String(payload.length);
        res.writeHead(200, responseHeaders);
        res.end(payload);
      };
      const onError = () => {
        if (decided) return;
        decided = true;
        cleanup();
        if (!res.headersSent && !res.destroyed) {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Upstream response failed' }));
        } else if (!res.destroyed) {
          res.destroy();
        }
      };
      upstreamRes.on('data', onData);
      upstreamRes.once('end', onEnd);
      upstreamRes.once('error', onError);
    } else {
      res.writeHead(upstreamRes.statusCode || 502, responseHeaders);
      upstreamRes.pipe(res);
    }
    if (!isReadMethod) {
      // 写请求断开后仍收完 Worker 回执，删除锁不能提前释放或被暂停的响应流挂住。
      const drain = () => { upstreamRes.unpipe(res); upstreamRes.resume(); };
      if (res.destroyed) drain(); else res.once('close', drain);
    }
  });
  if (effectiveHeaderTimeoutMs > 0) {
    upstream.setTimeout(effectiveHeaderTimeoutMs, () => {
      upstream.destroy(Object.assign(new Error('Local service response timeout'), { code: 'ETIMEDOUT' }));
    });
  }
  upstream.once('close', done);
  upstream.on('error', error => {
    if (res.destroyed) return;
    if (!res.headersSent) {
      const status = error?.code === 'ETIMEDOUT' ? 504 : 502;
      sendJson(res, status, { error: status === 504 ? 'Local service timeout' : `Local service unavailable: ${error.message}` });
    } else res.destroy(error);
  });
  // 中断的半截上传不可能再写完，立即收回上游连接。已完整提交的写入仍须等 Worker 回执，不能提前解除更新保护。
  const closeIncomplete = () => {
    if (!res.writableFinished && (!req.complete || isReadMethod || reqPath === '/api/danbooru/covers')) upstream.destroy();
  };
  if (res.destroyed) closeIncomplete();
  else res.once('close', closeIncomplete);
  req.pipe(upstream);
});

export async function handleImageTaggerRequest(req, res, url, lanSecret, imageTagger, configFile = LAN_CONFIG_FILE) {
  const statusRequest = url.pathname.endsWith('/status');
  if (req.method !== (statusRequest ? 'GET' : 'POST')) return sendJson(res, 405, { error: 'Method not allowed' });
  if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
  if (!statusRequest) {
    let policy;
    try { policy = await readTaggerRemoteAccess(configFile); }
    catch { policy = { enabled: false, origins: [] }; } // 配置损坏或不可读时保持来源校验关闭。
    if (!isTaggerOriginAllowed(req, policy)) return sendJson(res, 403, { error: '仅允许当前页面管理反推模型；HTTPS 入口需先配置允许的来源' });
  }
  try {
    if (statusRequest) return sendJson(res, 200, await imageTagger.status());
    if (url.pathname.endsWith('/pause')) { await imageTagger.pauseDownload(); return sendJson(res, 200, { success: true }); }
    if (url.pathname.endsWith('/model') || url.pathname.endsWith('/download') || url.pathname.endsWith('/delete')) {
      const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8'));
      if (typeof body?.model !== 'string') return sendJson(res, 400, { error: '请选择反推模型' });
      if (url.pathname.endsWith('/model')) await imageTagger.select(body.model);
      else if (url.pathname.endsWith('/delete')) await imageTagger.deleteModel(body.model);
      else imageTagger.startDownload(body.model);
      return sendJson(res, 200, { success: true });
    }
    const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(contentType)) return sendJson(res, 415, { error: '只支持 PNG、JPEG 和 WebP 图片' });
    const image = await readRequestBody(req, 20 * 1024 * 1024);
    if (!image.length) return sendJson(res, 400, { error: '图片内容为空' });
    const parseThreshold = name => {
      if (!url.searchParams.has(name)) return undefined;
      const value = Number(url.searchParams.get(name));
      if (!Number.isFinite(value) || value < 0.05 || value > 0.99) throw Object.assign(new Error('识别阈值无效'), { status: 400 });
      return value;
    };
    return sendJson(res, 200, await imageTagger.tag(image, { threshold: parseThreshold('threshold'), characterThreshold: parseThreshold('characterThreshold'), model: url.searchParams.get('model') || undefined }));
  } catch (error) { return sendJson(res, Number(error.status) || (statusRequest ? 503 : url.pathname === '/api/image-tagger' ? 500 : 400), { error: error.message || '反推模型操作失败' }); }
}

export async function handleComicInpaintRequest(req, res, url, lanSecret, lamaInpaint, configFile = LAN_CONFIG_FILE) {
  const statusRequest = url.pathname === '/api/comic-inpaint/status';
  if (req.method !== (statusRequest ? 'GET' : 'POST')) return sendJson(res, 405, { error: 'Method not allowed' });
  if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
  if (!statusRequest) {
    let policy;
    try { policy = await readTaggerRemoteAccess(configFile); }
    catch { policy = { enabled: false, origins: [] }; } // 配置损坏或不可读时保持来源校验关闭。
    if (!isTaggerOriginAllowed(req, policy)) return sendJson(res, 403, { error: '仅允许当前页面使用 LaMa 智能消除；HTTPS 入口需先配置允许的来源' });
  }
  try {
    if (statusRequest) return sendJson(res, 200, await lamaInpaint.status());
    if (url.pathname === '/api/comic-inpaint/download') {
      void lamaInpaint.startDownload().catch(() => {});
      return sendJson(res, 200, await lamaInpaint.status());
    }
    if (url.pathname === '/api/comic-inpaint/pause') {
      await lamaInpaint.pauseDownload();
      return sendJson(res, 200, await lamaInpaint.status());
    }
    if (url.pathname === '/api/comic-inpaint/delete') {
      await lamaInpaint.deleteModel();
      return sendJson(res, 200, await lamaInpaint.status());
    }
    if (url.pathname === '/api/comic-inpaint/erase') {
      const fields = await readMultipartFields(req, 20 * 1024 * 1024);
      if (!fields.image?.length || !fields.mask?.length) return sendJson(res, 400, { error: '请同时提供原图与蒙版' });
      const png = await lamaInpaint.inpaint(fields.image, fields.mask);
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': png.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      return res.end(png);
    }
    return sendJson(res, 404, { error: '未知智能消除接口' });
  } catch (error) {
    const status = Number(error.status) || (statusRequest ? 503 : url.pathname === '/api/comic-inpaint/erase' ? 500 : 400);
    if (status === 413) return sendJson(res, 413, { error: '图片体积超过 20 MB 上限，无法执行智能消除' });
    if (status >= 500) {
      // 内部异常只落服务端日志，绝不把本机绝对路径或堆栈回显给客户端。
      console.error('[comic-inpaint] 内部错误:', error);
      return sendJson(res, status, { error: '智能消除处理失败，请稍后重试' });
    }
    return sendJson(res, status, { error: error.message || '智能消除操作失败' });
  }
}

const readMultipartFields = async (req, limit) => {
  const contentType = String(req.headers['content-type'] || '');
  const boundary = /^multipart\/form-data\s*;/i.test(contentType) && /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  if (!boundary) throw Object.assign(new Error('请使用 multipart/form-data 提交图片与蒙版'), { status: 415 });
  const raw = await readRequestBody(req, limit);
  const separator = Buffer.from(`--${boundary[1] || boundary[2]}`);
  const fields = {};
  let cursor = raw.indexOf(separator);
  if (cursor < 0) throw Object.assign(new Error('表单内容无效'), { status: 400 });
  cursor += separator.length;
  while (cursor < raw.length) {
    if (raw[cursor] === 0x2d && raw[cursor + 1] === 0x2d) break;
    if (raw[cursor] === 0x0d && raw[cursor + 1] === 0x0a) cursor += 2;
    else if (raw[cursor] === 0x0a) cursor += 1;
    const headerEnd = raw.indexOf('\r\n\r\n', cursor);
    if (headerEnd < 0) throw Object.assign(new Error('表单内容无效'), { status: 400 });
    const headersText = raw.subarray(cursor, headerEnd).toString('utf8');
    const next = raw.indexOf(separator, headerEnd + 4);
    if (next < 0) throw Object.assign(new Error('表单内容无效'), { status: 400 });
    let contentEnd = next;
    if (raw[contentEnd - 2] === 0x0d && raw[contentEnd - 1] === 0x0a) contentEnd -= 2;
    else if (raw[contentEnd - 1] === 0x0a) contentEnd -= 1;
    const name = /content-disposition:[^\r\n]*\bname="([^"]+)"/i.exec(headersText)?.[1];
    if (name && !(name in fields)) fields[name] = raw.subarray(headerEnd + 4, contentEnd);
    cursor = next + separator.length;
  }
  return fields;
};

export async function createMediaGateway({ port = 3000, workerPort = 3001, workerReady = null, lanSecret = '', outboundProxyUrl = '', pixivFetch, pixivTokenDir, pixivWebLogin, requestStorageSwitch, pickDirectory = pickStorageDirectory, pickArtistFile = pickArtistSampleFile } = {}) {
// 静态前端资源直接由网关从 dist/ 提供：页面与资源加载不依赖 workerd，也不占用其请求槽。
const STATIC_CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};
const DIST_ROOT = join(process.env.NAI_STORAGE_RUNTIME_ROOT || (process.env.NAI_PACKAGED === '1' ? process.env.NAI_APP_ROOT : process.cwd()), 'dist');
// 不可变哈希静态产物内存 LRU 缓存（最多 64 文件 / 24 MB，含预压缩 gzip 字节，电脑与手机刷新零磁盘 IO）。
const STATIC_CACHE_MAX_FILES = 64;
const STATIC_CACHE_MAX_BYTES = 24 * 1024 * 1024;
const staticFileCache = new Map();
let staticCacheBytes = 0;
const putStaticCache = (key, entry) => {
  const bytes = entry.raw.length + (entry.gzipped?.length || 0);
  if (bytes > 6 * 1024 * 1024) return;
  if (staticFileCache.has(key)) {
    const prev = staticFileCache.get(key);
    staticCacheBytes -= prev.raw.length + (prev.gzipped?.length || 0);
    staticFileCache.delete(key);
  }
  while (staticFileCache.size >= STATIC_CACHE_MAX_FILES || (staticCacheBytes + bytes > STATIC_CACHE_MAX_BYTES && staticFileCache.size > 0)) {
    const oldestKey = staticFileCache.keys().next().value;
    const oldest = staticFileCache.get(oldestKey);
    staticCacheBytes -= oldest.raw.length + (oldest.gzipped?.length || 0);
    staticFileCache.delete(oldestKey);
  }
  staticFileCache.set(key, entry);
  staticCacheBytes += bytes;
};
const serveDistFile = async (req, res, url) => {
  let pathname = url.pathname;
  try { pathname = decodeURIComponent(pathname); } catch { return false; }
  if (pathname.includes('..') || pathname.includes('\0')) return false;
  const relative = pathname.replace(/^\/+/, '') || 'index.html';
  const root = relative.startsWith('tag-data/')
    ? (process.env.NAI_TAG_DATA_DIR ? dirname(process.env.NAI_TAG_DATA_DIR) : join(process.cwd(), 'public'))
    : DIST_ROOT;
  const filePath = join(root, relative);
  if (!filePath.startsWith(root)) return false;
  const ext = extname(filePath).toLowerCase();
  // 带内容哈希的构建产物可永久缓存；入口与清单文件禁用缓存。
  const immutable = relative.startsWith('assets/') || /[.-][a-f0-9]{8,}\./i.test(relative);
  const wantGzip = req.method !== 'HEAD' && acceptsGzip(req) && COMPRESSIBLE_STATIC_EXTS.has(ext);
  let entry = immutable ? staticFileCache.get(filePath) : null;
  if (entry) {
    staticFileCache.delete(filePath);
    staticFileCache.set(filePath, entry);
  } else {
    let raw;
    try { raw = await readFile(filePath); } catch { return false; }
    entry = { raw, gzipped: null };
    if (immutable) putStaticCache(filePath, entry);
  }
  const contentType = STATIC_CONTENT_TYPES[ext] || 'application/octet-stream';
  const cacheControl = immutable ? 'public, max-age=31536000, immutable' : 'no-cache';
  if (wantGzip && entry.raw.length >= 1024) {
    if (!entry.gzipped) {
      const compressed = await gzipAsync(entry.raw, { level: 5 });
      if (compressed.length < entry.raw.length) {
        if (immutable) {
          entry = { raw: entry.raw, gzipped: compressed };
          putStaticCache(filePath, entry);
        } else {
          entry = { raw: entry.raw, gzipped: compressed };
        }
      }
    }
    if (entry.gzipped) {
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Encoding': 'gzip',
        'Content-Length': entry.gzipped.length,
        Vary: 'Accept-Encoding',
        'Cache-Control': cacheControl,
      });
      res.end(entry.gzipped);
      return true;
    }
  }
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': entry.raw.length,
    'Cache-Control': cacheControl,
    ...(COMPRESSIBLE_STATIC_EXTS.has(ext) ? { Vary: 'Accept-Encoding' } : {}),
  });
  res.end(req.method === 'HEAD' ? undefined : entry.raw);
  return true;
};
  const proxyAgent = outboundProxyUrl ? new ProxyAgent({ uri: outboundProxyUrl, headersTimeout: 0, bodyTimeout: 0 }) : null;
  const longWaitDirectAgent = outboundProxyUrl ? null : new Agent({ headersTimeout: 0, bodyTimeout: 0 });
  const isGlobalMockDispatcher = () => getGlobalDispatcher() !== initialGlobalDispatcher || getGlobalDispatcher()?.constructor?.name === 'MockAgent';
  const remoteFetch = (url, options = {}) => undiciFetch(url, { ...options, ...(proxyAgent ? { dispatcher: proxyAgent } : {}) });
  // 网关实例级远程图床熔断器：同一外部图床连续超时/502-504 后短暂快返 503，防止拖垮本地连接池。
  const remoteHostCircuitBreaker = createRemoteHostCircuitBreaker();
  // 生图／排队中转等待可能超过 undici 默认 300s headersTimeout/bodyTimeout；交由业务 AbortSignal.timeout 精确控制。
  const generationRemoteFetch = (url, options = {}) => {
    const dispatcher = proxyAgent || (isGlobalMockDispatcher() ? undefined : longWaitDirectAgent);
    return undiciFetch(url, { ...options, ...(dispatcher ? { dispatcher } : {}) });
  };
  const artistSamples = createArtistSamples({ cacheDir: join(process.env.NAI_RESOURCE_ROOT || join(process.cwd(), 'local-cache'), 'artist-samples'), loadPreferences: () => getStoragePreferences(), savePreferences: patch => updateStoragePreferences(patch), pickFile: pickArtistFile, fetchRemote: remoteFetch });
  const danbooruResponseCache = createResponseMemoryCache({
    maxEntries: 256, maxBytes: 64 * 1024 * 1024,
    cacheable: value => {
      if (value.status !== 200) return false;
      try { const data = JSON.parse(value.body.toString('utf8')); return Array.isArray(data) && data.length > 0; } catch { return false; }
    },
  });
  const danbooruLimiter = createDanbooruLimiter();
  const danbooruDiskCache = createDanbooruDiskCache(join(process.env.NAI_RESOURCE_ROOT || join(process.cwd(), 'local-cache'), 'danbooru-queries'));
  // GitHub releases.atom 公开订阅源短时内存缓存（5 分钟），避免重复点击检查时频繁外连。
  const releaseAtomCache = { fetchedAt: 0, body: '', etag: '' };
  const RELEASE_ATOM_CACHE_TTL_MS = 5 * 60 * 1000;
  let collectorReset = Promise.resolve();
  const styleCollector = new StyleCollector({
    worker: async (action, body) => {
      if (action === 'position' && body === undefined) await collectorReset;
      return requestWorkerJson(`/api/internal/style-collector/${action}`, internalWorkerRequest, workerPort, {
        method: body === undefined ? 'GET' : 'POST', body, headers: { 'x-nai-collector-control': 'true' },
      });
    },
    proxyUrl: outboundProxyUrl,
    modelMappings: () => getNaiRuntime().metadataModelMappings || {},
  });
  const collectorSubscribers = new Set();
  // 服务重启默认关闭，并使上一进程尚未完成的提交失效（待 workerReady 后与 Vibe 恢复并行执行）。
  const cloudQueue = new CloudQueueCoordinator(remoteFetch);
  const tasks = new GenerationTasks();
  const imageTagger = new ImageTaggerService(remoteFetch, {
    loadPreference: () => requestWorkerJson('/api/internal/image-tagger/preferences', internalWorkerRequest, workerPort, { headers: { 'x-nai-tagger-control': 'true' } }),
    savePreference: body => requestWorkerJson('/api/internal/image-tagger/preferences', internalWorkerRequest, workerPort, { method: 'PUT', body, headers: { 'x-nai-tagger-control': 'true' } }),
  });
  const lamaInpaint = new LamaInpaintService(remoteFetch);
  const cloudQueueStore = await loadCloudQueuePreferences();
  cloudQueue.waitTimeoutMs = cloudQueueStore.generationTimeoutSeconds * 1000;
  const currentGenerationTimeoutMs = () => cloudQueueStore.generationTimeoutSeconds * 1000;
  const getCloudQueueScope = async req => {
    const keyHash = keyHashFromRequest(req);
    const resolved = resolveCloudQueuePreferences(cloudQueueStore, keyHash);
    if (resolved.migrated) await saveCloudQueuePreferences(cloudQueueStore);
    return { keyHash, preferences: resolved.preferences };
  };
  const billableJobPayload = payload => {
    const p = payload.parameters;
    const effectiveRefs = p._local_character_references?.enabled
      ? filterEffectiveCharacterReferences(
        p._local_character_references.slots,
        getNaiModelCapability(payload.model, getNaiRuntime()),
        Boolean(p.mask) || payload.action === 'infill',
      )
      : [];
    return { ...payload, parameters: { ...p,
      ...(effectiveRefs.length ? { director_reference_images_cached: effectiveRefs } : {}),
      ...(p._local_vibes?.enabled ? { reference_image_multiple_cached: p._local_vibes.slots } : {}),
    } };
  };
  const generationJobs = createDesktopGenerationJobs({
    tasks, workerPort, gatewayUrl: () => `http://127.0.0.1:${server.address().port}`,
    readQueue: job => job.lastQueueTaskId ? cloudQueue.get(job.executionKeyHash || job.key, job.lastQueueTaskId) : null,
    readCleanup: job => job.lastQueueTaskId ? cloudQueue.get(job.executionKeyHash || job.key, job.lastQueueTaskId)?.cleanupError : undefined,
    onImageGenerated: (job, usedAuthorization) => {
      if (!job.poolEnabled || !Array.isArray(job.poolMembers) || !job.poolMembers.length) return;
      const now = Date.now();
      // 成图后后台静默刷新：立刻刷新刚用过的 Key，并顺带更新超过 5 分钟未刷新的成员，完全不阻塞看图与下一张发车。
      for (const entry of job.poolMembers) {
        const auth = `Bearer ${String(entry.key).trim()}`;
        const fetchedAt = novelAiSubscriptionFetchedAt.get(auth) || 0;
        const failedAt = novelAiSubscriptionFailedAt.get(auth) || 0;
        if (failedAt > 0 && now - failedAt < SUBSCRIPTION_FAILURE_COOLDOWN_MS) continue;
        const isUsed = auth === usedAuthorization;
        if (!isUsed && novelAiSubscriptions.has(auth) && now - fetchedAt < POOL_IDLE_BG_REFRESH_TTL) continue;
        const gwUrl = String(entry.gatewayUrl || '').trim();
        void probeNovelAiSubscription(auth, {
          gatewayUrl: gwUrl,
          requestRemote: remoteFetch,
          includeGatewayQuota: !novelAiGatewayQuotaCache.has(auth),
          forceGatewayQuota: false,
          subTimeoutMs: 15_000,
          quotaTimeoutMs: 2_500,
        }).catch(() => {});
      }
    },
    estimate: async (job, fresh, setStage) => {
      const payload = job.descriptor.payload;
      const priced = billableJobPayload(payload);
      const checkRollQuota = job.context.checkRollQuota;
      if (checkRollQuota) fresh = true;
      // 开启 Key 池时，批内每张生成前均按满圈率优先动态选 Key；优先复用干净缓存零阻塞发车，成图后再后台异步刷新。
      let pool = null;
      try {
        const poolRes = await requestWorkerJson('/api/nai-key-vault/pool', internalWorkerRequest, workerPort);
        if (checkRollQuota && (typeof poolRes?.pool?.enabled !== 'boolean' ||
          (poolRes.pool.enabled && (!Array.isArray(poolRes.pool.memberIds) || !poolRes.pool.memberIds.length)))) throw new Error('Key 池配置无效');
        if (poolRes?.pool?.enabled === true && Array.isArray(poolRes.pool.memberIds) && poolRes.pool.memberIds.length > 0) {
          pool = poolRes.pool;
        }
      } catch {
        // 助手不能在无法确认 Key 池配置时回退到单 Key。
        if (checkRollQuota) throw Object.assign(new Error('无法核实 Key 池配置，已停止生成'), { code: 'quota_unknown' });
      }
      if (pool) {
        job.poolEnabled = true;
        const baseCost = estimateNovelAiGenerationCost(priced, false, true);
        if (baseCost > 0) {
          throw Object.assign(new Error('Key 池模式仅用于 Opus 免费额度生成，当前参数需要消耗 Anlas，已停止后续生成。'), { code: 'pool_paid_blocked', status: 400 });
        }
        const vaultRes = await requestWorkerJson('/api/nai-key-vault', internalWorkerRequest, workerPort);
        const entries = Array.isArray(vaultRes?.entries) ? vaultRes.entries : [];
        const byId = new Map(entries.filter(entry => entry.billingMode !== 'per-use').map(entry => [entry.id, entry]));
        const members = pool.memberIds.map(id => byId.get(id)).filter(Boolean);
        job.poolMembers = members;
        const lastAuth = job.executionAuthorization || (job.historyIds.length > 0 ? job.context.authorization : '');
        const now = Date.now();
        const refreshed = new Set();
        const probeMember = async entry => {
          const auth = `Bearer ${String(entry.key).trim()}`;
          refreshed.add(auth);
          const gwUrl = String(entry.gatewayUrl || '').trim();
          // 静态车位上限（v5Capacity）走 10 分钟缓存，不阻塞等待 /api/me/quota。
          return probeNovelAiSubscription(auth, {
            gatewayUrl: gwUrl,
            requestRemote: remoteFetch,
            includeGatewayQuota: true,
            forceGatewayQuota: false,
            subTimeoutMs: 30_000,
            quotaTimeoutMs: 2_500,
          });
        };
        const requireOpusQuota = getNaiRuntime().usageLimitedModels.includes(payload.model);
        const pickCleanCached = () => {
          const cleanCandidates = members
            .filter(entry => {
              const auth = `Bearer ${String(entry.key).trim()}`;
              return novelAiSubscriptions.has(auth) && !novelAiSubscriptionDirty.has(auth);
            })
            .map(entry => ({ entry, info: novelAiSubscriptions.get(`Bearer ${String(entry.key).trim()}`) || null }));
          return cleanCandidates.length ? selectBackendPoolMember(cleanCandidates, lastAuth, { requireOpusQuota }) : null;
        };

        // 1) 快路径：优先从干净缓存（后台刷新已完成或尚未动用的密钥）直接选 Key，余额高于 1% 安全线则零阻塞秒发车。
        let picked = pickCleanCached();
        const safeFastStart = Boolean(
          picked?.ok
          && (!requireOpusQuota || picked.remaining > POOL_LOW_QUOTA_SYNC_THRESHOLD),
        );
        if (safeFastStart) {
          // 若池里还有从未拉取过的成员，顺手在后台预热，不阻塞本次发车。
          for (const entry of members) {
            const auth = `Bearer ${String(entry.key).trim()}`;
            const failedAt = novelAiSubscriptionFailedAt.get(auth) || 0;
            if (!novelAiSubscriptions.has(auth) && !(failedAt > 0 && now - failedAt < SUBSCRIPTION_FAILURE_COOLDOWN_MS)) {
              void probeMember(entry).catch(() => {});
            }
          }
        } else {
          // 2) 同步核对路径：仅在冷启动无缓存、无干净可用密钥、或剩余额度跌入 ≤ 1% 低额警戒区时才同步联网核实。
          setStage?.('checking_pool');
          await Promise.allSettled(members.map(async entry => {
            const auth = `Bearer ${String(entry.key).trim()}`;
            const failedAt = novelAiSubscriptionFailedAt.get(auth) || 0;
            const recentlyFailed = failedAt > 0 && (now - failedAt < SUBSCRIPTION_FAILURE_COOLDOWN_MS);
            const isDirty = novelAiSubscriptionDirty.has(auth);
            const info = novelAiSubscriptions.get(auth);
            const rawPercent = Number(info?.usage?.percent);
            const lowQuota = !info || !info.usage || info.usage.isNegative === true || !Number.isFinite(rawPercent) || rawPercent <= POOL_LOW_QUOTA_SYNC_THRESHOLD;
            const mustRefresh = isDirty
              || (!info && !recentlyFailed)
              || (lowQuota && !recentlyFailed);
            if (!mustRefresh) return;
            await probeMember(entry);
          }));
          picked = selectBackendPoolMember(
            members.map(entry => ({ entry, info: novelAiSubscriptions.get(`Bearer ${String(entry.key).trim()}`) || null })),
            lastAuth,
            { requireOpusQuota },
          );
          // 准备宣告全池耗尽前，再复核一次本轮未刷新的成员，避免旧 0% 缓存误停。
          if (!picked.ok && picked.code === 'pool_exhausted') {
            const unrefreshed = members.filter(entry => !refreshed.has(`Bearer ${String(entry.key).trim()}`));
            if (unrefreshed.length) {
              await Promise.allSettled(unrefreshed.map(probeMember));
              picked = selectBackendPoolMember(
                members.map(entry => ({ entry, info: novelAiSubscriptions.get(`Bearer ${String(entry.key).trim()}`) || null })),
                lastAuth,
                { requireOpusQuota },
              );
            }
          }
        }
        if (!picked || !picked.ok) {
          throw Object.assign(new Error(picked?.message || 'Key 池中当前没有可用的 Opus 密钥，已停止后续生成'), { code: picked?.code || 'pool_unavailable', status: picked?.code === 'pool_unavailable' ? 503 : 400 });
        }
        job.executionAuthorization = picked.authorization;
        job.executionKeyHash = keyHashFromAuthorization(picked.authorization);
        if (checkRollQuota) {
          // 连续 Roll 的停止线必须按实际选中的账户复核，不能沿用其他成员或上一张的余额。
          const info = await probeMember(picked.entry);
          if (!info?.ok) throw Object.assign(new Error('无法核实 Key 池额度'), { code: 'quota_unknown' });
          picked.info = info.sanitized;
        }
        const cost = estimateNovelAiGenerationCost(priced, picked.info.usage?.isNegative === true, picked.info.active === true && picked.info.tier >= 3);
        if (checkRollQuota && cost > 0) throw Object.assign(new Error('Key 池模式仅允许免费生成'), { code: 'pool_paid_blocked' });
        checkRollQuota?.(picked.info, cost, 'pool');
        return cost;
      }
      job.poolEnabled = false;

      const authorization = job.context.authorization;
      job.executionAuthorization = authorization;
      job.executionKeyHash = job.key;
      let subscriptionUnsupported = false;
      if (fresh) {
        setStage?.('checking_quota');
        try {
          const connection = await requestWorkerJson('/api/nai-key-vault/connection', internalWorkerRequest, workerPort, { headers: { authorization } });
          const gatewayUrl = connection.gatewayUrl || '';
          if (checkRollQuota && connection.billingMode === 'per-use') {
            // 按次渠道没有 Anlas 单价与余额。只能按已确认的调用次数提交。
            checkRollQuota(null, 0, 'per-use');
            return 0;
          }
          // 单 Key 批内核实费用只依赖 /user/subscription，不阻塞等待 /api/me/quota，复用已有配额缓存。
          const result = await probeNovelAiSubscription(authorization, {
            gatewayUrl,
            requestRemote: remoteFetch,
            includeGatewayQuota: false,
            subTimeoutMs: 30_000,
          });
          if (result.unsupported) subscriptionUnsupported = true;
          else if (!result.ok) throw new Error('账号额度刷新失败');
        } catch (cause) {
          if (checkRollQuota && cause?.code === 'roll_channel_changed') throw cause;
          throw Object.assign(new Error('无法核实当前额度，已停止后续生成'), { code: 'quota_refresh_failed', status: 503 });
        }
      }
      const subscription = novelAiSubscriptions.get(authorization);
      if (checkRollQuota && (!subscription || subscriptionUnsupported)) throw Object.assign(new Error('无法核实当前额度，已停止后续生成'), { code: 'quota_unknown' });
      if (!subscription && !fresh) return job.approvedCost;
      if (!subscription && !subscriptionUnsupported) throw Object.assign(new Error('无法核实当前额度，已停止后续生成'), { code: 'quota_refresh_failed', status: 503 });
      // 网关不提供额度接口时降级而不中止：按“无 Opus 免费档”的保守价估算，超过已确认费用仍会请求确认。
      if (!subscription) return estimateNovelAiGenerationCost(priced, false, false);
      const cost = estimateNovelAiGenerationCost(priced, subscription.usage?.isNegative === true, subscription.active === true && subscription.tier >= 3);
      checkRollQuota?.(subscription, cost);
      return cost;
    },
  });
  const agentRollServices = (req, scope) => ({
    readNaiBalance: () => readNaiBalanceForRequest(req, workerPort, { requestRemote: remoteFetch }),
    getNaiRuntime,
    readArtistPacks: () => artistSamples.status(false),
    readArtistCatalog: pack => artistSamples.catalog(pack),
    ...createAgentRollJobs({
      jobs: generationJobs, key: scope.keyHash,
      context: { authorization: String(req.headers.authorization || ''), cookie: String(req.headers.cookie || ''), host: getForwardHost(req), ip: normalizeIp(req.socket.remoteAddress) },
      setInterval: () => tasks.setInterval(scope.keyHash, scope.preferences.generationIntervalSeconds, scope.preferences.generationIntervalJitterPercent),
    }),
  });
  const agentGenerationQueue = (keyHash, action) => runAgentGenerationQueue(action, keyHash, tasks, generationJobs);
  const agentInspectImageTags = async (buffer, options = {}) => {
    const status = await imageTagger.status();
    if (!status.downloaded) throw new Error('反推模型尚未就绪；请先在设置中下载并选择模型');
    return imageTagger.tag(buffer, {
      ...(Number.isFinite(options.threshold) ? { threshold: options.threshold } : {}),
      ...(Number.isFinite(options.characterThreshold) ? { characterThreshold: options.characterThreshold } : {}),
      ...(typeof options.model === 'string' ? { model: options.model } : {}),
    });
  };
  const cache = new ThumbnailCache();
  // 图库浏览预热：feed/搜索返回后后台抓取缩略图写盘，滚动时缓存命中秒出。
  const thumbnailPreWarmer = createThumbnailPreWarmer({
    cache,
    loadOriginal: source => source.startsWith('/api/artist-samples/') ? artistSamples.readImage(source) : requestRemoteBuffer(source, remoteFetch, { circuitBreaker: remoteHostCircuitBreaker }),
  });
  // 创作助手按需动态加载（避开启动期静态解析 pi-agent-core / pi-ai 约 0.4s 耗时），
  // 并在服务就绪数秒后后台静默预热，兼顾秒启与首次点开无感知延迟。
  let promptAgentInstance = null;
  let promptAgentInitPromise = null;
  const ensurePromptAgent = async () => {
    if (promptAgentInstance) return promptAgentInstance;
    if (!promptAgentInitPromise) {
      promptAgentInitPromise = import('./prompt-agent.mjs')
        .then(async ({ PromptAgentService }) => {
          const instance = new PromptAgentService({
            lanSecret,
            outboundProxyUrl,
            getDefaultExportDirectory: () => getDefaultExportDirectory(process.cwd()),
          });
          await instance.init();
          promptAgentInstance = instance;
          return instance;
        })
        .catch(error => {
          promptAgentInitPromise = null;
          throw error;
        });
    }
    return promptAgentInitPromise;
  };
  const stChatu8Bridge = new StChatu8Bridge({
    projectRoot: process.cwd(),
    requestWorkerJson: (path, options) => requestWorkerJson(path, internalWorkerRequest, workerPort, options),
    requestWorkerBuffer: path => requestWorkerBuffer(path, internalWorkerRequest, workerPort),
    modelMappings: () => getNaiRuntime().metadataModelMappings || {},
  });
  const stBaiBaiBridge = new StBaiBaiBridge({
    projectRoot: process.cwd(),
    requestWorkerJson: (path, options) => requestWorkerJson(path, internalWorkerRequest, workerPort, options),
    requestWorkerBuffer: path => requestWorkerBuffer(path, internalWorkerRequest, workerPort),
    modelMappings: () => getNaiRuntime().metadataModelMappings || {},
  });
  // Pixiv 图库只在本机 media gateway 提供：worker 部署不含任何 Pixiv 逻辑，
  // /api/pixiv 在 Cloudflare 上必然 401/404（fail closed）。
  const pixivGallery = new PixivGalleryService({
    fetch: pixivFetch || remoteFetch,
    tokenDir: pixivTokenDir || join(process.cwd(), 'local-data'),
  });
  const comicFontManager = createComicFontManager({
    cacheRoot: process.env.NAI_RESOURCE_ROOT || join(process.cwd(), 'local-cache'),
    fetchImpl: remoteFetch,
  });
  // 网页登录编排器：成功令牌经 generation 防竞态写入并清 feed 缓存；gateway 退出也清理。
  const webLoginOrchestrator = pixivWebLogin || new PixivWebLoginOrchestrator({
    fetch: pixivFetch || remoteFetch,
    getGeneration: () => pixivGallery.store.generation,
    onTokens: async (tokens, session) => {
      await pixivGallery.importWebLoginTokens(tokens, { expectedGeneration: session.expectedGeneration });
    },
  });
  // 本地子系统初始化互不依赖，并行执行并与 Worker 启动重叠以压缩冷启动耗时；
  // 缩略图目录对账延后至服务就绪后后台执行，避免大缓存目录拖慢冷启动。
  await Promise.all([
    cache.init({ deferReconcile: true }),
    stChatu8Bridge.init(),
    stBaiBaiBridge.init(),
    pixivGallery.init(),
  ]);
  if (workerReady) await workerReady;
  collectorReset = styleCollector.worker('session', { session: '' }).catch(() => {});
  await Promise.all([
    collectorReset,
    recoverPendingVibeEncodings(workerPort),
  ]);
  stChatu8Bridge.startHistorySync();
  stBaiBaiBridge.startHistorySync();
  // 后台同步官方 Web 应用常量（模型清单、限额换算、免费门槛、成本系数）。
  // 走网关代理分流（remoteFetch）：与订阅接口一致，避免直连被 TUN 出口抖动黑洞导致部分提取失败。
  void initNaiRuntimeSync(remoteFetch);

  // 用户会话最近一次请求时间：历史缩略图预热必须让行，避免抢占真实浏览的并发槽。
  let lastUserTrafficAt = 0;
  const markUserTraffic = () => { lastUserTrafficAt = Date.now(); };
  const historyIndexStatus = {
    running: false,
    total: 0,
    completed: 0,
    generated: 0,
    skipped: 0,
    failed: 0,
    startedAt: 0,
    completedAt: 0,
  };
  let historyIndexPromise = null;

  const warmHistorySources = async (sources, variant = 'thumb-960', onProgress) => {
    let cursor = 0;
    const workers = Array.from({ length: Math.min(THUMBNAIL_JOB_CONCURRENCY, sources.length) }, async () => {
      while (cursor < sources.length) {
        const source = sources[cursor++];
        if (cache.has(source, variant)) {
          onProgress?.('skipped');
          continue;
        }
        try {
      const validated = getValidatedSource(source);
      const loadOriginal = () => validated.type === 'local'
        ? requestWorkerBuffer(validated.source, internalWorkerRequest, workerPort)
        : validated.type === 'artist-sample' ? artistSamples.readImage(validated.source)
        : validated.type === 'st-chatu8-history'
          ? stChatu8Bridge.readHistoryImage(validated.externalId).then(image => ({
            status: 200,
            buffer: image.buffer,
            headers: { 'content-type': image.contentType },
          }))
        : validated.type === 'st-baibai-history'
          ? stBaiBaiBridge.readHistoryImage(validated.externalId).then(image => ({
            status: 200,
            buffer: image.buffer,
            headers: { 'content-type': image.contentType },
          }))
          : requestRemoteBuffer(validated.source, remoteFetch, { circuitBreaker: remoteHostCircuitBreaker });
      await cache.get(validated.source, variant, loadOriginal);
          onProgress?.('generated');
        } catch {
          onProgress?.('failed');
        }
      }
    });
    await Promise.all(workers);
  };

  try {
    const recentHistory = await requestWorkerJson('/api/local-history/media-index?page=0&pageSize=20&includeCount=0', internalWorkerRequest, workerPort);
    await warmHistorySources((recentHistory.items || []).map(item => item.imageUrl).filter(Boolean));
  } catch {
    // History warming is an optimization and must never block local startup.
  }

  const buildHistoryIndex = () => {
    if (historyIndexPromise) return historyIndexPromise;
    historyIndexPromise = (async () => {
      Object.assign(historyIndexStatus, {
        running: true,
        total: 0,
        completed: 0,
        generated: 0,
        skipped: 0,
        failed: 0,
        startedAt: Date.now(),
        completedAt: 0,
      });
      for (let page = 0; ; page++) {
        // 用户正在使用时退避：把缩略图并发与 D1 查询让给真实浏览请求。
        while (Date.now() - lastUserTrafficAt < 3000) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        const result = await requestWorkerJson(`/api/local-history/media-index?page=${page}&pageSize=100&includeCount=${page === 0 ? '1' : '0'}`, internalWorkerRequest, workerPort);
        const items = result.items || [];
        if (page === 0) historyIndexStatus.total = Number(result.count || items.length);
        if (!items.length) break;
        await warmHistorySources(items.map(item => item.imageUrl).filter(Boolean), 'thumb-960', outcome => {
          historyIndexStatus.completed++;
          historyIndexStatus[outcome]++;
        });
        if (items.length < 100) break;
      }
      historyIndexStatus.running = false;
      historyIndexStatus.completedAt = Date.now();
    })().catch(() => {
      historyIndexStatus.running = false;
      historyIndexStatus.failed++;
      historyIndexStatus.completedAt = Date.now();
    }).finally(() => { historyIndexPromise = null; });
    return historyIndexPromise;
  };

  let updating = false;
  let deletingVibe = false;
  const activeWrites = new Set();
  const activeHandlers = new Set();
  const assertVibeDeletionIdle = (req, vibeId) => {
    assertVibeEncodingIdle(vibeId);
    if (tasks.size || [...generationJobs.jobs.values()].some(job => !['succeeded', 'cancelled', 'failed'].includes(job.state))
      || [...activeWrites, ...activeHandlers].some(other => other !== req && !['GET', 'HEAD', 'OPTIONS'].includes(other.method))
      || promptAgentInstance?.activeAgents.size || promptAgentInstance?.startingAgents.size || styleCollector.run || stChatu8Bridge.historySyncPromise || stBaiBaiBridge.historySyncPromise) {
      throw Object.assign(new Error('生成、助手、收集或资料写入尚未完成，暂时不能永久删除 Vibe'), { status: 409, code: 'vibe_delete_busy' });
    }
  };
  const handleRequest = async (req, res) => {
    if (updating) return sendJson(res, 503, { error: '工坊正在安装更新，请稍后重新连接' });
    if (deletingVibe && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return sendJson(res, 409, { error: '正在永久删除 Vibe，请稍后再保存或启动任务', code: 'vibe_delete_busy' });
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      activeWrites.add(req);
      const finished = () => activeWrites.delete(req);
      res.once('finish', finished); res.once('close', finished);
    }
    markUserTraffic();
    let url;
    try { url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`); } catch { return sendJson(res, 400, { error: 'Invalid request URL' }); }
    const vibeReferences = req.method === 'GET' && url.pathname.match(/^\/api\/vibes\/([^/]+)\/references$/);
    if (vibeReferences) {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const vibeId = decodeURIComponent(vibeReferences[1]);
      const encodingId = url.searchParams.get('encodingId') || undefined;
      const workerResult = await requestWorkerJson(req.url, req, workerPort);
      const sources = Array.isArray(workerResult?.sources) ? [...workerResult.sources] : [];
      const unreadableSources = Array.isArray(workerResult?.unreadableSources) ? [...workerResult.unreadableSources] : [];
      try {
        let existingEncodingIds;
        if (encodingId !== undefined) {
          const { item } = await requestWorkerJson(`/api/vibes/${encodeURIComponent(vibeId)}`, req, workerPort);
          if (item?.id !== vibeId || !Array.isArray(item.encodings) || item.encodings.some(entry => typeof entry?.id !== 'string')) throw new Error('无法核对');
          existingEncodingIds = item.encodings.map(entry => entry.id);
        }
        await (await ensurePromptAgent()).assertVibeNotReferenced(vibeId, encodingId, existingEncodingIds);
      } catch (cause) {
        const unreadable = String(cause?.message || '').includes('无法核对');
        const target = unreadable ? unreadableSources : sources;
        if (!target.includes('创作助手草稿')) target.push('创作助手草稿');
      }
      return sendJson(res, 200, { sources, unreadableSources });
    }
    const vibeDeletion = req.method === 'DELETE' && url.pathname.match(/^\/api\/vibes\/([^/]+)(?:\/encodings\/([^/]+))?$/);
    if (vibeDeletion) {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const force = ['1', 'true'].includes(String(url.searchParams.get('force') || '').toLowerCase());
      deletingVibe = true;
      try {
        const vibeId = decodeURIComponent(vibeDeletion[1]), encodingId = vibeDeletion[2] === undefined ? undefined : decodeURIComponent(vibeDeletion[2]);
        assertVibeDeletionIdle(req, vibeId);
        if (!force) {
          let existingEncodingIds;
          if (encodingId !== undefined) {
            try {
              const { item } = await requestWorkerJson(`/api/vibes/${encodeURIComponent(vibeId)}`, req, workerPort);
              if (item?.id !== vibeId || !Array.isArray(item.encodings) || item.encodings.some(entry => typeof entry?.id !== 'string')) throw new Error();
              existingEncodingIds = item.encodings.map(entry => entry.id);
            } catch { throw Object.assign(new Error('无法核对 Vibe 编码列表，暂时不能永久删除'), { status: 409 }); }
          }
          await (await ensurePromptAgent()).assertVibeNotReferenced(vibeId, encodingId, existingEncodingIds);
        }
        assertVibeDeletionIdle(req, vibeId);
        return await proxyRequest(req, res, workerPort);
      } finally { deletingVibe = false; }
    }
    if (url.pathname.startsWith('/api/artist-samples/')) {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const canManage = localFileManagementPlatform() && collectorLocalRequest(req);
      try {
        if (req.method === 'GET' && url.pathname === '/api/artist-samples/status') return sendJson(res, 200, await artistSamples.status(canManage));
        if (req.method === 'GET' && url.pathname === '/api/artist-samples/catalog') return sendJson(res, 200, await artistSamples.catalog(url.searchParams.get('pack')));
        if (req.method === 'GET' && url.pathname === '/api/artist-samples/lookup') return sendJson(res, 200, await artistSamples.lookup(url.searchParams.get('pack'), url.searchParams.get('tag') || ''));
        if (req.method === 'POST' && url.pathname === '/api/artist-samples/lookup-batch') {
          const body = await readJsonBody(req, 64 * 1024);
          return sendJson(res, 200, await artistSamples.lookupBatch(body.pack ?? 'v45', body.tags));
        }
        if (req.method === 'GET' && url.pathname === '/api/artist-samples/image') {
          const image = await artistSamples.readImage(url.pathname + url.search);
          res.writeHead(200, { 'Content-Type': image.headers['content-type'], 'Content-Length': image.buffer.length, 'Cache-Control': 'private, max-age=3600' }); return res.end(image.buffer);
        }
        if (url.pathname === '/api/artist-samples/control') {
          if (req.method !== 'POST' || !canManage || req.headers['x-nai-local-control'] !== 'true') return sendJson(res, 403, { error: '画师图包管理只允许工坊电脑本机页面操作' });
          const body = await readJsonBody(req, 4096), result = await artistSamples.control(body.action, body.pack, body.file);
          return sendJson(res, 200, { ...result, status: await artistSamples.status(canManage) });
        }
        return sendJson(res, 404, { error: '未知画师样张接口' });
      } catch (error) { return sendJson(res, error.status || 400, { error: error.code ? '画师图包文件不可读取，请重新选择或建立索引' : error.message || '画师图包读取失败' }); }
    }
    if (url.pathname === '/api/local-maintenance/export-location') {
      return handleExportLocationRequest(req, res, { workspace: process.cwd(), canManage: collectorLocalRequest(req), pickDirectory,
        systemDirectory: process.env.NAI_PACKAGED === '1' ? process.env.NAI_EXPORT_SYSTEM_DIR || '' : '' });
    }
    if (url.pathname === '/api/local-maintenance/storage') {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const canManage = localFileManagementPlatform() && collectorLocalRequest(req);
      const mode = process.env.NAI_PACKAGED === '1' ? 'desktop' : 'source';
      const workspace = process.cwd(), dataDir = process.env.NAI_STORAGE_DATA_ROOT || workspace;
      const anchor = process.env.NAI_STORAGE_ANCHOR || workspace;
      if (req.method === 'GET') return sendJson(res, 200, await storageLocationStatus({ anchor, dataDir, workspace, mode, canManage }));
      if (!canManage || req.method !== 'POST' || req.headers['x-nai-local-control'] !== 'true') return sendJson(res, 403, { error: '存储管理只允许工坊电脑本机页面操作' });
      const body = await readJsonBody(req, 8192);
      if (body.action === 'pickDirectory') return sendJson(res, 200, await pickDirectory(typeof body.initialPath === 'string' ? body.initialPath : ''));
      if (body.action === 'openDirectory') { await openInExplorer(body.path); return sendJson(res, 200, { success: true }); }
      if (!requestStorageSwitch) throw new Error('请使用完整工坊启动入口管理存储位置');
      const preferences = await getStoragePreferences(workspace);
      const kind = body.action === 'switchData' ? 'data' : body.action === 'setCacheDir' ? 'cache' : '';
      const followData = kind === 'cache' && body.directory === '';
      const target = followData ? join(workspace, 'local-cache') : body.directory;
      const request = { kind, operation: kind === 'cache' ? 'migrate' : body.operation, target, followData };
      await validateStorageSwitch({ ...request, source: kind === 'data' ? dataDir : preferences.cacheDir || join(workspace, 'local-cache'), workspace, mode, runtime: process.env.NAI_STORAGE_RUNTIME_ROOT, installRoot: process.env.NAI_STORAGE_INSTALL_ROOT });
      return sendJson(res, 200, await requestStorageSwitch(request));
    }
    if (url.pathname.startsWith('/api/internal/style-collector/')) return sendJson(res, 403, { error: 'Forbidden' });
    if (url.pathname.startsWith('/api/style-collector/')) {
      if (!collectorLocalRequest(req)) return sendJson(res, 403, { error: '收集模式只允许电脑本机页面控制' });
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'GET' && url.pathname === '/api/style-collector/state') return sendJson(res, 200, styleCollector.state());
      if (req.method === 'GET' && url.pathname === '/api/style-collector/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        const update = state => {
          if (res.destroyed || res.writableEnded) return;
          if (res.writableLength > 128 * 1024) return res.destroy();
          res.write(`data: ${JSON.stringify(state)}\n\n`);
        };
        collectorSubscribers.add(res); styleCollector.on('state', update); update(styleCollector.state());
        const heartbeat = setInterval(() => { if (!res.destroyed && !res.writableEnded) res.write(': heartbeat\n\n'); }, 15_000); heartbeat.unref();
        res.on('error', () => res.destroy());
        res.on('close', () => { collectorSubscribers.delete(res); clearInterval(heartbeat); styleCollector.off('state', update); });
        return;
      }
      if (req.method !== 'POST' || req.headers['x-nai-local-control'] !== 'true') return sendJson(res, 403, { error: 'Forbidden' });
      try {
        const action = url.pathname.split('/').pop();
        const body = await readJsonBody(req, action === 'appearance' ? 16_384 : 4096);
        const state = await styleCollector.command(action, action === 'appearance' ? body : body.id);
        return sendJson(res, 200, state);
      } catch (error) { return sendJson(res, 400, { error: error.message || '收集操作失败' }); }
    }
    if (url.pathname.startsWith('/api/assets/covers/') && req.method === 'OPTIONS') {
      const origin = isLoopbackOrigin(req.headers.origin) ? req.headers.origin : '';
      if (!origin) return sendJson(res, 403, { error: 'Forbidden' });
      res.writeHead(204, {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      });
      return res.end();
    }
    if (url.pathname === '/api/st-chatu8/preferences' || url.pathname === '/api/st-baibai/preferences') {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      if (!['GET', 'POST'].includes(req.method)) return sendJson(res, 405, { error: 'Method not allowed' });
      const isBaiBai = url.pathname === '/api/st-baibai/preferences';
      const bridge = isBaiBai ? stBaiBaiBridge : stChatu8Bridge;
      try {
        const preferences = req.method === 'POST'
          ? await bridge.setPreferences(async () => {
            const body = JSON.parse((await readRequestBody(req, 16 * 1024)).toString('utf8') || '{}');
            return requestWorkerJson(url.pathname, req, workerPort, { method: 'POST', body });
          })
          : await bridge.refreshPreferences(() => requestWorkerJson(url.pathname, req, workerPort));
        sendJson(res, 200, preferences);
        if (req.method === 'POST' && preferences.enabled) bridge.startHistorySync();
        return;
      } catch (error) {
        return sendJson(res, Number(error.status) || 400, { error: error.message || (isBaiBai ? '柏宝绘同步设置失败' : '智绘姬同步设置失败') });
      }
    }
    if (url.pathname.startsWith('/api/integrations/st-chatu8/') || url.pathname.startsWith('/api/integrations/st-baibai/')) {
      const isBaiBai = url.pathname.startsWith('/api/integrations/st-baibai/');
      const bridge = isBaiBai ? stBaiBaiBridge : stChatu8Bridge;
      const otherBridge = isBaiBai ? stChatu8Bridge : stBaiBaiBridge;
      const prefix = isBaiBai ? '/api/integrations/st-baibai' : '/api/integrations/st-chatu8';
      const bridgeLabel = isBaiBai ? '柏宝绘' : 'st-chatu8';
      const isLocalRequest = isLoopbackRequest(req);
      const historyImageId = isBaiBai ? stBaiBaiHistoryImageId(url.pathname) : stChatu8HistoryImageId(url.pathname);
      if (req.method === 'OPTIONS') {
        if (!isLocalRequest || !isLoopbackOrigin(req.headers.origin)) return sendJson(res, 403, { error: 'Forbidden' });
        res.writeHead(204, {
          'Access-Control-Allow-Origin': req.headers.origin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600',
          Vary: 'Origin',
        });
        return res.end();
      }
      if (historyImageId) {
        try {
          const image = await readLanStChatu8HistoryImage(req, lanSecret, bridge, historyImageId);
          res.writeHead(200, {
            'Content-Type': image.contentType,
            'Content-Length': image.buffer.length,
            'Cache-Control': 'private, max-age=3600',
            'X-Content-Type-Options': 'nosniff',
          });
          return res.end(image.buffer);
        } catch (error) {
          if (error.code === 'LAN_ACCESS_REQUIRED') return sendJson(res, 401, { error: error.message, code: error.code });
          return sendJson(res, Number(error.status) || 404, { error: error.message || `${bridgeLabel} 原图不存在` });
        }
      }
      if (!isLocalRequest) return sendJson(res, 403, { error: `${bridgeLabel} 桥接只允许本机 SillyTavern 使用` });
      try {
        if (url.pathname === `${prefix}/status` && req.method === 'GET') {
          await bridge.refreshPreferences();
          return sendBridgeJson(req, res, 200, bridge.status());
        }
        if (url.pathname === `${prefix}/extension/files` && req.method === 'GET') {
          const extensionDir = join(process.env.NAI_STORAGE_RUNTIME_ROOT || process.cwd(), 'sillytavern-extension', 'npm-bridge');
          const [manifest, index, style, readme] = await Promise.all([
            readFile(join(extensionDir, 'manifest.json'), 'utf8'),
            readFile(join(extensionDir, 'index.js'), 'utf8'),
            readFile(join(extensionDir, 'style.css'), 'utf8'),
            readFile(join(extensionDir, 'README.md'), 'utf8'),
          ]);
          return sendBridgeJson(req, res, 200, {
            files: {
              'manifest.json': manifest,
              'index.js': index,
              'style.css': style,
              'README.md': readme,
            },
          });
        }
        if (url.pathname === `${prefix}/extension/install` && req.method === 'POST') {
          const body = JSON.parse((await readRequestBody(req, 16 * 1024)).toString('utf8') || '{}');
          const stRoot = String(body.sillyTavernRoot || '').trim() || bridge.root || otherBridge.root;
          const result = await installSillyTavernBridgeExtension({
            sillyTavernRoot: stRoot,
            targetUrl: body.targetUrl,
            projectRoot: process.env.NAI_STORAGE_RUNTIME_ROOT || process.cwd(), workspaceRoot: process.cwd(),
          });
          // 安装成功后同步绑定两边桥接的酒馆根目录，使历史零拷贝与封面读取立即可用。
          const resolvedRoot = result.sillyTavernRoot || stRoot;
          await bridge.setRoot(resolvedRoot, { strict: false });
          await otherBridge.setRoot(resolvedRoot, { strict: false });
          if (bridge.enabled) bridge.startHistorySync();
          if (otherBridge.enabled) otherBridge.startHistorySync();
          return sendBridgeJson(req, res, 200, { ...result, status: bridge.status(), baiBaiStatus: stBaiBaiBridge.status(), chatu8Status: stChatu8Bridge.status() });
        }
        if (url.pathname === `${prefix}/root` && req.method === 'POST') {
          const body = JSON.parse((await readRequestBody(req, 16 * 1024)).toString('utf8') || '{}');
          await bridge.setRoot(body.sillyTavernRoot, { strict: true });
          await otherBridge.setRoot(body.sillyTavernRoot, { strict: false });
          await bridge.refreshPreferences();
          if (bridge.enabled) bridge.startHistorySync();
          if (otherBridge.enabled) otherBridge.startHistorySync();
          return sendBridgeJson(req, res, 200, bridge.status());
        }
        if (url.pathname === `${prefix}/history/scan` && req.method === 'POST') {
          await bridge.refreshPreferences();
          bridge.assertEnabled();
          await bridge.syncHistory();
          return sendBridgeJson(req, res, 200, bridge.status());
        }
        if (url.pathname === `${prefix}/sync` && req.method === 'POST') {
          const payload = JSON.parse((await readRequestBody(req, 64 * 1024 * 1024)).toString('utf8') || '{}');
          return sendBridgeJson(req, res, 200, await bridge.sync(payload));
        }
        if (url.pathname === `${prefix}/artist-receipts` && req.method === 'POST') {
          const payload = JSON.parse((await readRequestBody(req, 64 * 1024 * 1024)).toString('utf8') || '{}');
          return sendBridgeJson(req, res, 200, await bridge.acknowledgeArtists(payload));
        }
        const vibeFileMatch = url.pathname.match(isBaiBai ? /^\/api\/integrations\/st-baibai\/vibes\/([^/]+)\/file$/ : /^\/api\/integrations\/st-chatu8\/vibes\/([^/]+)\/file$/);
        if (vibeFileMatch && req.method === 'GET') {
          const file = await bridge.readVibeFile(decodeURIComponent(vibeFileMatch[1]));
          const origin = isLoopbackOrigin(req.headers.origin) ? req.headers.origin : '';
          res.writeHead(200, {
            'Content-Type': file.contentType,
            'Content-Length': file.buffer.length,
            'Cache-Control': 'no-store',
            ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
          });
          return res.end(file.buffer);
        }
        return sendBridgeJson(req, res, 404, { error: `${bridgeLabel} 桥接接口不存在` });
      } catch (error) {
        return sendBridgeJson(req, res, Number(error.status) || 400, { error: error.message || `${bridgeLabel} 同步失败` });
      }
    }
    // 局域网密码：解锁与改密由网关实时读取 local-data/lan-access.json 承载，
    // 改密后立即生效无需重启（worker 的 env.PIN 是启动快照，仅作本机直连兜底）。
    if (url.pathname === '/api/lan/unlock') return handleLanUnlock(req, res, { secret: lanSecret });
    if (url.pathname === '/api/lan/pin') return handleLanPinUpdate(req, res, { secret: lanSecret });
    if (url.pathname === '/api/lan/tagger-remote-access') return handleTaggerRemoteAccess(req, res, { secret: lanSecret });
    // 先于路由分支按需加载创作助手（保持下方 /api/prompt-agent/ 分支体原样以兼容 Android 路由抽取）。
    if (url.pathname.startsWith('/api/prompt-agent/') && !hasValidLanCookie(req, lanSecret)) {
      return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
    }
    const promptAgent = url.pathname.startsWith('/api/prompt-agent/') ? await ensurePromptAgent() : null;
    if (url.pathname.startsWith('/api/prompt-agent/')) {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        if (url.pathname === '/api/prompt-agent/providers') {
          if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
          return sendJson(res, 200, { items: promptAgent.listProviders() });
        }
        if (url.pathname === '/api/prompt-agent/custom-providers') {
          if (req.method === 'GET') return sendJson(res, 200, { items: promptAgent.listCustomProviders() });
          if (req.method === 'POST' || req.method === 'PUT') {
            const body = JSON.parse((await readRequestBody(req, 128 * 1024)).toString('utf8') || '{}');
            return sendJson(res, req.method === 'POST' ? 201 : 200, await promptAgent.saveCustomProvider(body));
          }
          return sendJson(res, 405, { error: 'Method not allowed' });
        }
        if (url.pathname === '/api/prompt-agent/custom-providers/test') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 128 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.testCustomProvider(body));
        }
        if (url.pathname === '/api/prompt-agent/custom-providers/models') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 128 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.fetchCustomProviderModels(body));
        }
        if (url.pathname.startsWith('/api/prompt-agent/custom-providers/')) {
          if (req.method !== 'DELETE') return sendJson(res, 405, { error: 'Method not allowed' });
          const providerId = decodeURIComponent(url.pathname.slice('/api/prompt-agent/custom-providers/'.length));
          return sendJson(res, 200, await promptAgent.deleteCustomProvider(providerId));
        }
        if (url.pathname === '/api/prompt-agent/auth/login') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 32 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.loginProvider(String(body.provider || ''), body));
        }
        if (url.pathname === '/api/prompt-agent/auth/logout') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 8 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.logoutProvider(String(body.provider || '')));
        }
        if (url.pathname === '/api/prompt-agent/available-models') {
          if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
          return sendJson(res, 200, { items: promptAgent.listAvailableModels() });
        }
        if (url.pathname === '/api/prompt-agent/selection') {
          if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 8 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.selectModel(String(body.provider || ''), String(body.model || '')));
        }
        if (url.pathname === '/api/prompt-agent/config') {
          if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
          return sendJson(res, 200, promptAgent.publicConfig());
        }
        if (url.pathname === '/api/prompt-agent/permissions') {
          if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.setPermissionMode(body.mode));
        }
        if (url.pathname === '/api/prompt-agent/creative-direct') {
          if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.setCreativeDirect(body?.enabled));
        }
        if (url.pathname === '/api/prompt-agent/creative-direct-rules') {
          if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 16 * 1024 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.setCreativeDirectRules(body?.rules));
        }
        if (url.pathname === '/api/prompt-agent/creative-direct-presets') {
          if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 32 * 1024 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.saveCreativeDirectPresets(body?.presets));
        }
        if (url.pathname === '/api/prompt-agent/model-creative-direct') {
          if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 8 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.setModelCreativeDirect(body));
        }
        if (url.pathname === '/api/prompt-agent/search-api') {
          if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.setSearchApi({ enabled: body?.enabled, baseUrl: body?.baseUrl, apiKey: body?.apiKey }));
        }
        if (url.pathname === '/api/prompt-agent/local-image' || url.pathname === '/api/prompt-agent/local-file') {
          if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
          const scope = await getCloudQueueScope(req);
          const image = await promptAgent.localImages.asset({ sessionId: url.searchParams.get('sessionId') || '', keyHash: scope.keyHash || '' }, url.searchParams.get('id') || '');
          res.writeHead(200, { 'Content-Type': image.mimeType, 'Content-Length': image.buffer.length, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
          return res.end(image.buffer);
        }
        if (url.pathname === '/api/prompt-agent/export') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const scope = await getCloudQueueScope(req);
          const sessionId = decodeURIComponent(String(req.headers['x-agent-session'] || ''));
          const filename = decodeURIComponent(String(req.headers['x-agent-filename'] || ''));
          const buffer = await readRequestBody(req, 30 * 1024 * 1024);
          return sendJson(res, 200, promptAgent.localImages.registerExport({ sessionId, keyHash: scope.keyHash || '' }, filename, buffer));
        }
        if (url.pathname === '/api/prompt-agent/tag-translations') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 32 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await handleTagTranslationRequest(promptAgent, body));
        }
        if (url.pathname === '/api/prompt-agent/models') {
          if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
          return sendJson(res, 200, { items: promptAgent.getModels(url.searchParams.get('provider') || '') });
        }
        if (url.pathname === '/api/prompt-agent/sessions') {
          if (req.method === 'GET') return sendJson(res, 200, { items: await promptAgent.listSessions() });
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 8 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 201, await promptAgent.createSession(body));
        }
        if (url.pathname.startsWith('/api/prompt-agent/sessions/')) {
          const versionRoute = url.pathname.match(/^\/api\/prompt-agent\/sessions\/([^/]+)\/prompt-versions(?:\/([^/]+))?$/);
          if (versionRoute) {
            const sessionId = decodeURIComponent(versionRoute[1]), versionId = versionRoute[2] ? decodeURIComponent(versionRoute[2]) : '';
            if (req.method === 'GET') return sendJson(res, 200, versionId ? await promptAgent.readPromptVersion(sessionId, versionId, Object.fromEntries(url.searchParams)) : await promptAgent.listPromptVersions(sessionId, Object.fromEntries(url.searchParams)));
            if (req.method === 'POST' && !versionId || req.method === 'PATCH' && versionId) {
              const body = JSON.parse((await readRequestBody(req, 4 * 1024 * 1024)).toString('utf8') || '{}');
              return sendJson(res, 200, versionId ? await promptAgent.finishPromptVersion(sessionId, versionId, body.afterDraft) : await promptAgent.savePromptVersion(sessionId, { ...body, source: 'page', scope: 'draft' }));
            }
            return sendJson(res, 405, { error: 'Method not allowed' });
          }
          if (url.pathname.endsWith('/compact')) {
            if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
            const sessionId = decodeURIComponent(url.pathname.slice('/api/prompt-agent/sessions/'.length, -'/compact'.length));
            const body = JSON.parse((await readRequestBody(req, 8 * 1024)).toString('utf8') || '{}');
            const controller = new AbortController();
            const abort = () => { if (!res.writableEnded) controller.abort(); };
            req.on('aborted', abort);
            res.on('close', abort);
            try {
              const result = await promptAgent.compactSession(sessionId, { signal: controller.signal, language: body.language });
              if (!res.destroyed) return sendJson(res, 200, result);
              return;
            } catch (error) {
              if (!res.destroyed) throw error;
            } finally {
              req.off('aborted', abort);
              res.off('close', abort);
            }
          }
          const sessionId = decodeURIComponent(url.pathname.slice('/api/prompt-agent/sessions/'.length));
          if (req.method === 'PATCH') {
            const body = JSON.parse((await readRequestBody(req, 4 * 1024 * 1024)).toString('utf8') || '{}');
            return sendJson(res, 200, await promptAgent.updateSession(sessionId, body));
          }
          if (req.method === 'DELETE') {
            await promptAgent.deleteSession(sessionId);
            return sendJson(res, 200, { ok: true });
          }
          return sendJson(res, 405, { error: 'Method not allowed' });
        }
        if (url.pathname === '/api/prompt-agent/control') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 2 * 1024 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, promptAgent.controlSession(String(body.sessionId || ''), String(body.action || ''), String(body.message || ''), { ...body, keyHash: (await getCloudQueueScope(req)).keyHash }));
        }
        if (url.pathname === '/api/prompt-agent/session/reset') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 8 * 1024)).toString('utf8') || '{}');
          await promptAgent.resetSession(body.sessionId);
          return sendJson(res, 200, { ok: true });
        }
        if (url.pathname === '/api/prompt-agent/session/revise') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 16 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, { items: await promptAgent.reviseSessionMessage(String(body.sessionId || ''), String(body.messageId || ''), String(body.content || ''), body.characterReferences) });
        }
        if (url.pathname === '/api/prompt-agent/session') {
          if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
          return sendJson(res, 200, { items: await promptAgent.getSessionHistory(url.searchParams.get('sessionId') || '') });
        }
        if (url.pathname === '/api/prompt-agent/task') {
          if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
          return sendJson(res, 200, await promptAgent.getTask(url.searchParams.get('sessionId') || '', Number(url.searchParams.get('after') || 0), url.searchParams.get('runId') || '', url.searchParams.get('clientId') || ''));
        }
        if (url.pathname === '/api/prompt-agent/log') {
          if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
          return sendJson(res, 200, await promptAgent.getAuditLog(url.searchParams.get('sessionId') || ''));
        }
        const setAgentQueuePreferences = cloudQueueScope => async next => {
          if (!cloudQueueScope.keyHash) throw new Error('请先配置 NovelAI API Key，再修改该密钥的公共队列设置');
          const serviceUrl = normalizeCloudQueueServiceUrl(next.serviceUrl ?? cloudQueueScope.preferences.serviceUrl, { allowEmpty: true });
          if (next.enabled === true && !serviceUrl) throw new Error('请先填写公共队列服务地址');
          const preferences = normalizeCloudQueuePreferences({
            ...cloudQueueScope.preferences,
            ...next,
            serviceUrl,
          });
          cloudQueueStore.accounts[cloudQueueScope.keyHash] = preferences;
          cloudQueueScope.preferences = preferences;
          await saveCloudQueuePreferences(cloudQueueStore);
          return { ...preferences };
        };
        if (url.pathname === '/api/prompt-agent/project-action') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 32 * 1024)).toString('utf8') || '{}');
          const cloudQueueScope = await getCloudQueueScope(req);
          return sendJson(res, 200, await promptAgent.executeConfirmedProjectAction(body, {
            keyHash: cloudQueueScope.keyHash,
            ...agentRollServices(req, cloudQueueScope),
            setQueuePreferences: setAgentQueuePreferences(cloudQueueScope),
            requestJson: (path, options) => requestWorkerJson(path, req, workerPort, options),
            requestGatewayJson: (path, options) => requestGatewayApi(path, req, server.address().port, options),
            tagDictionary: method => requestTagDictionaryControl(method),
          }));
        }
        if (url.pathname === '/api/prompt-agent/classify-prompts') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 128 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.classifyPrompts(body, { requestJson: (path, options) => requestWorkerJson(path, req, workerPort, options) }));
        }
        if (url.pathname === '/api/prompt-agent/tidy-prompt') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 128 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.tidyPrompt(body));
        }
        if (url.pathname === '/api/prompt-agent/comic-storyboard/config') {
          if (req.method === 'GET') return sendJson(res, 200, promptAgent.publicComicStoryboardConfig());
          if (req.method === 'PUT') {
            const body = JSON.parse((await readRequestBody(req, 16 * 1024 * 1024)).toString('utf8') || '{}');
            return sendJson(res, 200, await promptAgent.saveComicStoryboardConfig(body));
          }
          return sendJson(res, 405, { error: 'Method not allowed' });
        }
        if (url.pathname === '/api/prompt-agent/comic-storyboard/models') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 64 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.fetchComicStoryboardCustomModels(body));
        }
        if (url.pathname === '/api/prompt-agent/comic-storyboard/test') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 16 * 1024 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.testComicStoryboardConfig(body));
        }
        if (url.pathname === '/api/prompt-agent/comic-storyboard') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 16 * 1024 * 1024)).toString('utf8') || '{}');
          const controller = new AbortController();
          const abort = () => { if (!res.writableEnded) controller.abort(); };
          res.once('close', abort);
          try {
            const result = await promptAgent.planComicStoryboard(body, controller.signal);
            if (!res.destroyed) return sendJson(res, 200, result);
          } finally { res.off('close', abort); }
          return;
        }
        if (url.pathname === '/api/prompt-agent/extract-candidates') {
          // 提示词／图片 → 六类库候选：只调一次当前助手模型，原词由本地重组保证不被改写。
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 16 * 1024 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.extractCandidates(body));
        }
        if (url.pathname === '/api/prompt-agent/library-prompts/preview') {
          // 预览某个库最终使用的 system prompt；带上当前输入框内容即可在保存前预览
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 64 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, promptAgent.previewLibrarySystemPrompt(body));
        }
        if (url.pathname === '/api/prompt-agent/library-prompts') {
          if (req.method === 'GET') return sendJson(res, 200, promptAgent.getLibraryPrompts());
          if (req.method === 'PUT' || req.method === 'POST') {
            const body = JSON.parse((await readRequestBody(req, 64 * 1024)).toString('utf8') || '{}');
            return sendJson(res, 200, await promptAgent.saveLibraryPrompts(body));
          }
          return sendJson(res, 405, { error: 'Method not allowed' });
        }
        if (url.pathname === '/api/prompt-agent/library' || url.pathname === '/api/prompt-agent/wardrobe') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 64 * 1024)).toString('utf8') || '{}');
            // 四类库统一由请求体 kind 选择；/wardrobe 固定为服饰。
          const result = url.pathname === '/api/prompt-agent/wardrobe'
            ? await promptAgent.generateWardrobePrompt(body)
            : await promptAgent.generateLibraryPrompt(body);
          return sendJson(res, 200, result);
        }
        if (url.pathname === '/api/prompt-agent/library-bundle') {
          // 一段话 → 六库提示词：一次调用产出六条，body 里的 dryRun 只回系统提示不调模型。
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          const body = JSON.parse((await readRequestBody(req, 64 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await promptAgent.generateLibraryBundle(body));
        }
        if (url.pathname === '/api/prompt-agent/run') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
          // Four 6 MB images become roughly 32 MB after Base64 encoding; leave
          // room for JSON and metadata while keeping a hard upper bound.
          const body = JSON.parse((await readRequestBody(req, 48 * 1024 * 1024)).toString('utf8') || '{}');
          if (body.mode !== 'retry' && !String(body.message || '').trim() && (!Array.isArray(body.images) || body.images.length === 0)) return sendJson(res, 400, { error: '请先告诉 Agent 你想做什么' });
          res.writeHead(200, {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          let terminal = false;
          const emit = event => { if (event.type === 'done' || event.type === 'error') terminal = true; if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`); };
          try {
            const cloudQueueScope = await getCloudQueueScope(req);
            await promptAgent.run(body, emit, undefined, {
              keyHash: cloudQueueScope.keyHash,
              generationQueue: action => agentGenerationQueue(cloudQueueScope.keyHash, action),
              inspectImageTags: agentInspectImageTags,
              requestJson: (path, options) => requestWorkerJson(path, req, workerPort, options),
              requestGatewayJson: (path, options) => requestGatewayApi(path, req, server.address().port, options),
              ...agentRollServices(req, cloudQueueScope),
              getQueuePreferences: () => ({ ...cloudQueueScope.preferences }),
              setQueuePreferences: setAgentQueuePreferences(cloudQueueScope),
              getStyleCollectorState: () => styleCollector.state(),
              controlStyleCollector: (action, id) => styleCollector.command(action, id),
              tagDictionary: method => requestTagDictionaryControl(method),
              requestBuffer: (path, maxBytes, signal) => requestAgentProjectImage(path, maxBytes, { req, workerPort, lanSecret, stChatu8Bridge, stBaiBaiBridge, signal }),
            });

          } catch (error) {
            if (!terminal) emit({ type: 'error', error: error.message || 'Agent 执行失败', ...(error?.detail ? { errorDetail: error.detail } : {}) });
          } finally {
            if (!res.writableEnded) res.end();
          }
          return;
        }
        return sendJson(res, 404, { error: 'Agent interface not found' });
      } catch (error) {
        return sendJson(res, Number(error.status) || 400, { error: error.message || 'Agent 请求失败' });
      }
    }
    if (['/api/image-tagger', '/api/image-tagger/status', '/api/image-tagger/model', '/api/image-tagger/download', '/api/image-tagger/pause', '/api/image-tagger/delete'].includes(url.pathname)) return handleImageTaggerRequest(req, res, url, lanSecret, imageTagger);
    if (['/api/comic-inpaint/status', '/api/comic-inpaint/download', '/api/comic-inpaint/pause', '/api/comic-inpaint/delete', '/api/comic-inpaint/erase'].includes(url.pathname)) return handleComicInpaintRequest(req, res, url, lanSecret, lamaInpaint);
    if (url.pathname === '/api/local-maintenance/status') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      let workerReady = false;
      try {
        const workerStatus = await requestWorkerJson('/api/lan/status', req, workerPort);
        workerReady = typeof workerStatus?.authorized === 'boolean';
      } catch {
        // 媒体网关仍可回应时，向设置页如实报告核心 Worker 未就绪。
      }
      return sendJson(res, 200, { gatewayReady: true, workerReady, lanUrls: getLanUrls(server.address().port), thumbnailCache: cache.stats() });
    }
    if (url.pathname === '/api/local-maintenance/backup/status') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        const status = await localBackupService.getStatus();
        return sendJson(res, 200, status);
      } catch (error) {
        return sendJson(res, 500, { error: error.message || '无法获取备份状态' });
      }
    }
    if (url.pathname === '/api/local-maintenance/backup/start') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8') || '{}');
        if (body.generationIntervalSeconds !== undefined) validateGenerationInterval(body.generationIntervalSeconds);
        const result = await localBackupService.startBackup(body);
        return sendJson(res, 200, result);
      } catch (error) {
        return sendJson(res, Number(error.status) || 500, { error: error.message || '启动备份失败' });
      }
    }
    if (url.pathname === '/api/local-maintenance/backup/config') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8') || '{}');
        const updated = await saveBackupConfig(body);
        return sendJson(res, 200, updated);
      } catch (error) {
        return sendJson(res, Number(error.status) || 400, { error: error.message || '保存备份配置失败' });
      }
    }
    if (url.pathname === '/api/local-maintenance/backup/open-folder') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      // 资源管理器窗口只会出现在电脑上：与存储管理一致，仅允许电脑本机页面唤起。
      if (!collectorLocalRequest(req) || req.headers['x-nai-local-control'] !== 'true') return sendJson(res, 403, { error: '打开目录只允许电脑本机页面操作' });
      try {
        const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8') || '{}');
        const targetPath = body.path || (await localBackupService.getStatus()).targetDir;
        const result = await openInExplorer(targetPath);
        return sendJson(res, 200, result);
      } catch (error) {
        return sendJson(res, 400, { error: error.message || '无法打开目录' });
      }
    }
    if (url.pathname === '/api/local-maintenance/backup/delete') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8') || '{}');
        const result = await localBackupService.deleteBackup(body.name);
        return sendJson(res, 200, result);
      } catch (error) {
        return sendJson(res, Number(error.status) || 400, { error: error.message || '删除备份失败' });
      }
    }
    if (url.pathname === '/api/local-maintenance/desktop-launcher/status') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        const status = getDesktopLauncherStatus({ projectDir: process.env.NAI_STORAGE_RUNTIME_ROOT || process.cwd() });
        return sendJson(res, 200, status);
      } catch (error) {
        return sendJson(res, 500, { error: error.message || '无法读取桌面启动器状态' });
      }
    }
    if (url.pathname === '/api/local-maintenance/desktop-launcher/create') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        await readRequestBody(req, 4096);
        const result = await createDesktopLauncher({ projectDir: process.env.NAI_STORAGE_RUNTIME_ROOT || process.cwd() });
        return sendJson(res, 200, result);
      } catch (error) {
        return sendJson(res, Number(error.status) || 500, { error: error.message || '创建桌面启动器失败' });
      }
    }
    if (url.pathname === '/api/local-maintenance/desktop-launcher/open-desktop') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        const result = await openDesktopFolder();
        return sendJson(res, 200, result);
      } catch (error) {
        return sendJson(res, 400, { error: error.message || '无法打开桌面目录' });
      }
    }
    if (url.pathname === '/api/local-maintenance/desktop-launcher/download') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      if (process.env.NAI_PACKAGED === '1') return sendJson(res, 409, { error: '安装版请使用 NAI Atelier 快捷方式或安装目录中的应用程序' });
      const content = Buffer.from(generateLauncherBatContent({ projectDir: process.env.NAI_STORAGE_RUNTIME_ROOT || process.cwd() }), 'utf8');
      res.writeHead(200, {
        'Content-Type': 'application/x-bat',
        'Content-Disposition': 'attachment; filename="NaiPromptManager.bat"',
        'Content-Length': content.length,
        'Cache-Control': 'no-store',
      });
      return res.end(content);
    }
    if (url.pathname.startsWith('/api/comic-fonts/')) {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        if (url.pathname === '/api/comic-fonts/status') {
          if (req.method !== 'GET') return sendJson(res, 405, { error: '仅支持 GET 请求' });
          return sendJson(res, 200, await comicFontManager.status());
        }
        if (url.pathname === '/api/comic-fonts/download') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: '仅支持 POST 请求' });
          const body = JSON.parse((await readRequestBody(req, 64 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await comicFontManager.downloadBuiltin(String(body.id || '').trim()));
        }
        if (url.pathname === '/api/comic-fonts/upload') {
          if (req.method !== 'POST') return sendJson(res, 405, { error: '仅支持 POST 请求' });
          const rawBody = await readRequestBody(req, COMIC_FONT_UPLOAD_LIMIT);
          const filenameHeader = req.headers['x-font-filename'];
          const rawName = Array.isArray(filenameHeader) ? filenameHeader[0] : (filenameHeader || 'custom.ttf');
          const filename = decodeURIComponent(String(rawName));
          return sendJson(res, 200, await comicFontManager.uploadCustomFont({ filename, buffer: rawBody }));
        }
        if (url.pathname.startsWith('/api/comic-fonts/file/')) {
          if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: '仅支持 GET 请求' });
          const id = decodeURIComponent(url.pathname.slice('/api/comic-fonts/file/'.length));
          const file = await comicFontManager.readFontFile(id);
          if (!file) return sendJson(res, 404, { error: '字体尚未下载或不存在' });
          res.writeHead(200, {
            'Content-Type': file.contentType,
            'Content-Length': file.buffer.length,
            'Cache-Control': 'public, max-age=31536000, immutable',
          });
          return req.method === 'HEAD' ? res.end() : res.end(file.buffer);
        }
        if (req.method === 'PATCH') {
          const id = decodeURIComponent(url.pathname.slice('/api/comic-fonts/'.length));
          const body = JSON.parse((await readRequestBody(req, 32 * 1024)).toString('utf8') || '{}');
          return sendJson(res, 200, await comicFontManager.renameCustomFont(id, body.name));
        }
        if (req.method === 'DELETE') {
          const id = decodeURIComponent(url.pathname.slice('/api/comic-fonts/'.length));
          return sendJson(res, 200, await comicFontManager.deleteFont(id));
        }
        return sendJson(res, 404, { error: '未知漫画字体接口' });
      } catch (error) {
        return sendJson(res, Number(error.status) || 400, { error: error.message || '漫画字体操作失败' });
      }
    }
    if (url.pathname === '/api/tag-dictionary') {
      if (req.method !== 'GET' && req.method !== 'POST') return sendJson(res, 405, { error: '仅支持 GET 或 POST 请求' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        return sendJson(res, 200, await requestTagDictionaryControl(req.method));
      } catch (error) {
        return sendJson(res, Number(error.status) || 503, { error: error.message || 'Tag 词库服务不可用' });
      }
    }
    if (url.pathname === '/api/tag-dictionary/delete') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: '仅支持 POST 请求' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        return sendJson(res, 200, await requestTagDictionaryDelete());
      } catch (error) {
        return sendJson(res, Number(error.status) || 503, { error: error.message || 'Tag 词库删除失败' });
      }
    }
    if (url.pathname === '/api/tag-dictionary/import') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: '仅支持 POST 请求' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      let uploaded;
      try {
        uploaded = await readRequestBody(req, TAG_DICTIONARY_IMPORT_LIMIT);
      } catch (error) {
        return sendJson(res, Number(error.status) || 400, { error: error.status === 413 ? `词库文件超过 ${TAG_DICTIONARY_IMPORT_LIMIT / 1024 / 1024} MB 上限，请确认选择的是 tag.sqlite` : (error.message || '词库文件上传中断') });
      }
      if (!uploaded.length) return sendJson(res, 400, { error: '没有收到词库文件，请重新选择' });
      try {
        return sendJson(res, 200, await requestTagDictionaryImport(uploaded));
      } catch (error) {
        return sendJson(res, Number(error.status) || 503, { error: error.message || 'Tag 词库导入失败' });
      }
    }
    if (url.pathname === '/pixiv-login-complete') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: '仅支持 GET 请求' });
      if (!isLoopbackIp(req.socket.remoteAddress) || !pixivGallery.status().connected) return sendJson(res, 404, { error: '登录完成页不可用' });
      const language = normalizeLanguage(webLoginOrchestrator.active?.language);
      let page = await readFile(new URL('./pixiv-login-complete.html', import.meta.url), 'utf8');
      page = page.replace('lang="zh-CN"', `lang="${language}"`);
      for (const message of ['Pixiv 已连接', '登录已完成，可以关闭此页', '回到工坊继续浏览。']) page = page.replaceAll(message, translate(language, message));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
      return res.end(page);
    }
    if (url.pathname.startsWith('/api/pixiv/')) {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        return await handlePixivGalleryRequest(req, res, url, pixivGallery, webLoginOrchestrator, thumbnailPreWarmer);
      } catch (error) {
        const payload = { error: error.message || 'Pixiv 请求失败', code: error.code || 'PIXIV_ERROR' };
        if (error.upstreamStatus) payload.upstreamStatus = Number(error.upstreamStatus);
        return sendJson(res, Number(error.status) || 502, payload);
      }
    }
    if (url.pathname === LOCAL_RELEASE_ATOM_PATH) {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      const now = Date.now();
      if (releaseAtomCache.body && now - releaseAtomCache.fetchedAt < RELEASE_ATOM_CACHE_TTL_MS) {
        res.writeHead(200, {
          'Content-Type': 'application/atom+xml; charset=utf-8',
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(releaseAtomCache.body);
        return;
      }
      const controller = new AbortController();
      const abort = () => { if (!res.writableEnded) controller.abort(); };
      res.once('close', abort);
      try {
        const upstreamHeaders = { Accept: 'application/atom+xml, application/xml;q=0.9, */*;q=0.1' };
        if (releaseAtomCache.etag && releaseAtomCache.body) {
          upstreamHeaders['If-None-Match'] = releaseAtomCache.etag;
        }
        const upstream = await remoteFetch(RELEASE_ATOM, {
          headers: upstreamHeaders,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        });
        if (upstream.status === 304 && releaseAtomCache.body) {
          releaseAtomCache.fetchedAt = Date.now();
          res.writeHead(200, {
            'Content-Type': 'application/atom+xml; charset=utf-8',
            'Cache-Control': 'private, max-age=300',
            'X-Content-Type-Options': 'nosniff',
          });
          res.end(releaseAtomCache.body);
          return;
        }
        if (!upstream.ok) {
          return sendJson(res, upstream.status === 429 ? 429 : 502, { error: `无法读取发行订阅（HTTP ${upstream.status}）` });
        }
        const xml = await upstream.text();
        releaseAtomCache.fetchedAt = Date.now();
        releaseAtomCache.body = xml;
        releaseAtomCache.etag = upstream.headers?.get?.('etag') || releaseAtomCache.etag;
        res.writeHead(200, {
          'Content-Type': 'application/atom+xml; charset=utf-8',
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(xml);
      } catch {
        if (!res.destroyed) sendJson(res, 502, { error: '无法连接 GitHub 发行订阅，请稍后重试' });
      } finally {
        res.off('close', abort);
      }
      return;
    }
    if (url.pathname === '/api/codex/data') {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      if (req.method !== 'GET') return sendJson(res, 405, { error: '法典仅支持读取' });
      const controller = new AbortController();
      const abort = () => { if (!res.writableEnded) controller.abort(); };
      res.once('close', abort);
      try {
        const response = await fetchCodexData(url.searchParams.get('url') || '', remoteFetch, controller.signal);
        const bytes = Buffer.from(await response.arrayBuffer());
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(bytes);
      } catch { if (!res.destroyed) sendJson(res, 502, { error: '法典连接失败，请稍后重试' }); }
      finally { res.off('close', abort); }
      return;
    }
    if (url.pathname === '/__internal/aitag-fetch') return handleAitagRemoteRequest(req, res, url, lanSecret, remoteFetch, remoteHostCircuitBreaker);
    if (url.pathname === '/__internal/danbooru-fetch') return handleDanbooruRemoteRequest(req, res, url, lanSecret, remoteFetch, danbooruResponseCache, danbooruLimiter, danbooruDiskCache);
    if (url.pathname === '/api/generation-job') {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const scope = await getCloudQueueScope(req);
      tasks.setInterval(scope.keyHash, scope.preferences.generationIntervalSeconds, scope.preferences.generationIntervalJitterPercent);
      return handleGenerationJobRequest(req, res, generationJobs, {
        allowed: request => hasValidLanCookie(request, lanSecret), keyHash: keyHashFromRequest,
        readBody: readRequestBody, sendJson, host: getForwardHost,
        ip: request => normalizeIp(request.socket.remoteAddress),
      });
    }
    if (url.pathname === '/api/generation-task') {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const scope = await getCloudQueueScope(req);
      return handleGenerationTaskRequest(req, res, lanSecret, tasks, { preferences: scope.preferences, jobs: generationJobs, saveInterval: async (seconds, jitterPercent) => {
        cloudQueueStore.accounts[scope.keyHash] = {
          ...resolveCloudQueuePreferences(cloudQueueStore, scope.keyHash).preferences,
          generationIntervalSeconds: seconds,
          ...(jitterPercent === undefined ? {} : { generationIntervalJitterPercent: jitterPercent }),
        };
        await saveCloudQueuePreferences(cloudQueueStore);
      } });
    }
    if (url.pathname === '/api/generate') {
      const { preferences } = await getCloudQueueScope(req);
      const gatewayUrl = await readNaiGatewayUrl(req, workerPort);
      return handleGenerateRequest(req, res, lanSecret, workerPort, cloudQueue, preferences, generationRemoteFetch, { tasks, gatewayUrl, generationTimeoutMs: currentGenerationTimeoutMs() });
    }
    if (url.pathname === '/api/generate-stream') {
      const { preferences } = await getCloudQueueScope(req);
      const gatewayUrl = await readNaiGatewayUrl(req, workerPort);
      return handleGenerateStreamRequest(req, res, lanSecret, workerPort, cloudQueue, preferences, generationRemoteFetch, { tasks, gatewayUrl, generationTimeoutMs: currentGenerationTimeoutMs() });
    }
    if (url.pathname === '/api/generation-timeout') {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const payload = () => ({
        timeoutSeconds: cloudQueueStore.generationTimeoutSeconds,
        defaultSeconds: DEFAULT_GENERATION_TIMEOUT_SECONDS,
        minSeconds: MIN_GENERATION_TIMEOUT_SECONDS,
        maxSeconds: MAX_GENERATION_TIMEOUT_SECONDS,
      });
      if (req.method === 'GET') return sendJson(res, 200, payload());
      if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
      try {
        const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8') || '{}');
        const timeoutSeconds = validateGenerationTimeoutSeconds(body.timeoutSeconds);
        cloudQueueStore.generationTimeoutSeconds = timeoutSeconds;
        cloudQueue.waitTimeoutMs = timeoutSeconds * 1000;
        await saveCloudQueuePreferences(cloudQueueStore);
        return sendJson(res, 200, payload());
      } catch (error) {
        return sendJson(res, Number(error.status) || 400, { error: error.message || '生图等待超时设置无效', code: error.code });
      }
    }
    if (url.pathname === '/api/novelai-subscription') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const authorization = String(req.headers.authorization || '');
      if (!authorization.startsWith('Bearer ')) return sendJson(res, 401, { error: '缺少 NovelAI API Key' });
      try {
        const gatewayUrl = await readNaiGatewayUrl(req, workerPort);
        const result = await probeNovelAiSubscription(authorization, {
          gatewayUrl,
          requestRemote: remoteFetch,
          includeGatewayQuota: true,
          forceGatewayQuota: true,
        });
        if (!result.ok) {
          return sendJson(res, 502, { error: gatewayUrl ? '网关余额查询失败' : 'NovelAI 订阅信息获取失败', upstreamStatus: result.status });
        }
        return sendJson(res, 200, result.sanitized);
      } catch (error) {
        return sendJson(res, 502, { error: error.message || 'NovelAI 订阅信息获取失败' });
      }
    }
    if (url.pathname === '/api/novelai-runtime') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      return sendJson(res, 200, getNaiRuntime());
    }
    if (url.pathname === '/api/generation-queue/preferences') {
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const scope = await getCloudQueueScope(req);
      if (req.method === 'GET') return sendJson(res, 200, scope.preferences);
      if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!scope.keyHash) return sendJson(res, 401, { error: '缺少 NovelAI API Key' });
      try {
        const body = JSON.parse((await readRequestBody(req, 4096)).toString('utf8') || '{}');
        const serviceUrl = normalizeCloudQueueServiceUrl(body.serviceUrl ?? scope.preferences.serviceUrl, { allowEmpty: true });
        if (body.enabled === true && !serviceUrl) {
          return sendJson(res, 400, { error: '请先填写公共队列服务地址' });
        }
        const preferences = normalizeCloudQueuePreferences({ ...scope.preferences, ...body, serviceUrl });
        cloudQueueStore.accounts[scope.keyHash] = preferences;
        await saveCloudQueuePreferences(cloudQueueStore);
        return sendJson(res, 200, preferences);
      } catch (error) {
        return sendJson(res, Number(error.status) || 400, { error: error.message || '公共队列设置无效' });
      }
    }
    if (url.pathname === '/api/generation-queue/status') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const keyHash = keyHashFromRequest(req);
      if (!keyHash) return sendJson(res, 401, { error: '缺少 NovelAI API Key' });
      const status = cloudQueue.get(keyHash, url.searchParams.get('taskId') || '');
      if (!status) return sendJson(res, 404, { error: '排队任务不存在' });
      const { controller, keyHash: _keyHash, ...safeStatus } = status;
      return sendJson(res, 200, safeStatus);
    }
    if (url.pathname === '/api/generation-queue/cancel') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      const keyHash = keyHashFromRequest(req);
      if (!keyHash) return sendJson(res, 401, { error: '缺少 NovelAI API Key' });
      const body = await readJsonBody(req, 4096);
      const status = cloudQueue.get(keyHash, String(body.taskId || ''));
      if (!status) return sendJson(res, 404, { error: '排队任务不存在' });
      if (!status.cancelable || !status.controller) return sendJson(res, 409, { error: '当前任务已不能取消' });
      status.controller.abort(new DOMException('用户已取消排队', 'AbortError'));
      cloudQueue.update(keyHash, status.taskId, { phase: 'cancelled', cancelable: false, controller: null });
      return sendJson(res, 200, { status: 'ok' });
    }
    const vibeEncodeMatch = url.pathname.match(/^\/api\/vibes\/([^/]+)\/encodings$/);
    if (vibeEncodeMatch) return handleVibeEncodeRequest(req, res, lanSecret, workerPort, decodeURIComponent(vibeEncodeMatch[1]), generationRemoteFetch, await readNaiGatewayUrl(req, workerPort), { generationTimeoutMs: currentGenerationTimeoutMs() });
    if (url.pathname === '/api/nai/upscale') return handleNaiUpscaleRequest(req, res, lanSecret, workerPort, generationRemoteFetch, await readNaiGatewayUrl(req, workerPort), { generationTimeoutMs: currentGenerationTimeoutMs() });
    if (url.pathname === '/api/nai/augment') return handleNaiAugmentRequest(req, res, lanSecret, workerPort, generationRemoteFetch, await readNaiGatewayUrl(req, workerPort), { generationTimeoutMs: currentGenerationTimeoutMs() });
    if (url.pathname === '/api/media/history-index/status') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      return sendJson(res, 200, historyIndexStatus);
    }
    if (url.pathname === '/api/media/cache') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        const variant = url.searchParams.get('variant') || '';
        if (!THUMB_WIDTHS.has(variant)) return sendJson(res, 400, { error: 'Invalid image variant' });
        const validated = getValidatedSource(url.searchParams.get('source'));
        if (validated.type !== 'local' || !/^\/api\/local-history\/[^/]+\/image$/i.test(validated.source)) {
          return sendJson(res, 400, { error: 'Only local history thumbnails can be cached' });
        }
        if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('image/webp')) {
          return sendJson(res, 415, { error: 'Only WebP thumbnails are supported' });
        }
        const thumbnail = await readRequestBody(req, 2 * 1024 * 1024);
        if (thumbnail.length < 12 || thumbnail.toString('ascii', 0, 4) !== 'RIFF' || thumbnail.toString('ascii', 8, 12) !== 'WEBP') {
          return sendJson(res, 400, { error: 'Invalid WebP thumbnail' });
        }
        const cached = await cache.put(validated.source, variant, thumbnail);
        return sendJson(res, 200, { cached: true, etag: cached.etag, bytes: thumbnail.length });
      } catch (error) {
        return sendJson(res, Number(error.status) || 500, { error: error.message || 'Unable to cache thumbnail' });
      }
    }
    if (url.pathname === '/api/media/prewarm') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });
      try {
        const body = JSON.parse((await readRequestBody(req, 64 * 1024)).toString('utf8') || '{}');
        const rawSources = Array.isArray(body.sources) ? body.sources.slice(0, 120) : [];
        const sources = [];
        for (const value of rawSources) {
          try {
            const validated = getValidatedSource(value);
            if (validated.type === 'remote') sources.push(validated.source);
          } catch { /* 非法来源跳过 */ }
        }
        const variant = body.variant || 'thumb-320';
        if (!THUMB_WIDTHS.has(variant)) return sendJson(res, 400, { error: 'Invalid prewarm variant' });
        const owner = typeof body.owner === 'string' ? body.owner.slice(0, 100) : '';
        const generation = Math.max(0, Number(body.generation) || 0);
        if (body.cancel === true) {
          thumbnailPreWarmer.cancel(owner, generation);
          return sendJson(res, 200, { queued: 0, pending: thumbnailPreWarmer.pendingCount });
        }
        const queued = thumbnailPreWarmer.enqueue(sources, { pinned: body.pin === true, variant, owner, generation, priority: Math.max(1, Math.min(2, Number(body.priority) || 2)) });
        return sendJson(res, 200, { queued, pending: thumbnailPreWarmer.pendingCount });
      } catch (error) {
        return sendJson(res, 400, { error: error.message || 'Invalid prewarm request' });
      }
    }
    // 静态前端资源由网关直接提供，/api 与 /__internal 继续转发给 workerd。
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/__internal/') && await serveDistFile(req, res, url)) return;
    if (url.pathname.startsWith('/assets/')) {
      const body = Buffer.from(JSON.stringify({ error: '静态资源文件不存在（页面版本可能已更新）' }));
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
      res.end(body);
      return;
    }
    if (url.pathname.startsWith('/tag-data/')) return sendJson(res, 404, { error: 'Tag 词库文件不存在' });
    if (url.pathname !== '/api/media') {
      const isCover = url.pathname.startsWith('/api/assets/covers/');
      const origin = isCover && isLoopbackOrigin(req.headers.origin) ? req.headers.origin : '';
      const extraHeaders = origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
      return proxyRequest(req, res, workerPort, extraHeaders);
    }
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
    if (!hasValidLanCookie(req, lanSecret)) return sendJson(res, 401, { error: '需要局域网访问密码', code: 'LAN_ACCESS_REQUIRED' });

    try {
      const variant = url.searchParams.get('variant') || '';
      if (variant !== 'original' && !THUMB_WIDTHS.has(variant)) return sendJson(res, 400, { error: 'Invalid image variant' });
      const validated = getValidatedSource(url.searchParams.get('source'));
      const previewTransform = url.searchParams.get('preview') || '';
      const supportsArtistPreview = validated.type === 'artist-sample' || (validated.type === 'local' && /^\/api\/(?:assets\/[^?#]+|inspirations\/[^/?#]+\/image)(?:\?[^#]*)?$/.test(validated.source));
      if (previewTransform && (!/^artist-sample-padding-v[12]$/.test(previewTransform) || !supportsArtistPreview)) {
        return sendJson(res, 400, { error: 'Invalid image preview transform' });
      }
      const controller = new AbortController();
      // 客户端提前断开/滚离时取消排队及无其他等待方的上游拉取；GET 结束即触发 req close，故以 res 未完成为准。
      const onClose = () => { if (!res.writableFinished) controller.abort(); };
      const onAborted = () => controller.abort();
      res.once?.('close', onClose);
      req.once?.('aborted', onAborted);
      try {
        const bypassCircuit = Boolean(url.searchParams.get('retry') && url.searchParams.get('retry') !== '0');
        const loadOriginal = signal => validated.type === 'local'
          ? requestWorkerBuffer(validated.source, req, workerPort, signal)
          : validated.type === 'artist-sample' ? artistSamples.readImage(validated.source)
          : validated.type === 'st-chatu8-history'
            ? stChatu8Bridge.readHistoryImage(validated.externalId).then(image => ({
              status: 200,
              buffer: image.buffer,
              headers: { 'content-type': image.contentType },
            }))
          : validated.type === 'st-baibai-history'
            ? stBaiBaiBridge.readHistoryImage(validated.externalId).then(image => ({
              status: 200,
              buffer: image.buffer,
              headers: { 'content-type': image.contentType },
            }))
          : requestRemoteBuffer(validated.source, remoteFetch, { signal, circuitBreaker: remoteHostCircuitBreaker, bypassCircuit });

        if (variant === 'original') {
          let isProxyRequiredOriginal = false;
          if (validated.type === 'remote') {
            try {
              const originalUrl = new URL(validated.source);
              const host = originalUrl.hostname.toLowerCase();
              isProxyRequiredOriginal = originalUrl.protocol === 'https:'
                && (!originalUrl.port || originalUrl.port === '443')
                && (host === PIXIV_IMAGE_HOST || host === AITAG_IMAGE_HOST || host === 'aitag.win' || host === 'cdn.donmai.us' || CODEX_MEDIA_HOSTS.includes(host));
            } catch {}
          }
          // 防盗链图床及法典原图经网关返回，避免 Referer 缺失或跨域阻断配置读取与图片取用。
          if (validated.type === 'local' || (validated.type === 'remote' && !isProxyRequiredOriginal)) {
            const location = validated.type === 'local'
              ? new URL(validated.source, `http://${req.headers.host || 'localhost'}`).toString()
              : validated.source;
            res.writeHead(302, {
              Location: location,
              'Cache-Control': 'private, max-age=3600',
              'X-Content-Type-Options': 'nosniff',
            });
            return res.end();
          }
          const original = await loadOriginal(controller.signal);
          if (controller.signal.aborted || res.destroyed) return;
          if (original.status >= 400) return sendJson(res, original.status, { error: 'Source image was not found' });
          res.writeHead(200, {
            'Content-Type': original.headers['content-type'] || 'application/octet-stream',
            'Content-Length': original.buffer.length,
            'Cache-Control': 'private, max-age=3600',
            'X-Content-Type-Options': 'nosniff',
          });
          return res.end(original.buffer);
        }

        // pin=1 表示固定保留（画师/角色封面缩略图），不参与 LRU 淘汰。
        const pinned = url.searchParams.get('pin') === '1';
        const thumbnail = await cache.get(validated.source, variant, loadOriginal, { pinned, previewTransform, signal: controller.signal });
        if (controller.signal.aborted || res.destroyed) return;
        if (matchesIfNoneMatch(req.headers['if-none-match'], thumbnail.etag)) {
          res.writeHead(304, {
            ETag: thumbnail.etag,
            'Cache-Control': 'private, max-age=31536000, immutable',
          });
          return res.end();
        }
        res.writeHead(200, {
          'Content-Type': 'image/webp',
          'Content-Length': thumbnail.buffer.length,
          'Cache-Control': 'private, max-age=31536000, immutable',
          ETag: thumbnail.etag,
          'X-Nai-Thumbnail-Bytes': thumbnail.buffer.length,
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(thumbnail.buffer);
      } catch (error) {
        if (controller.signal.aborted || error?.name === 'AbortError' || res.destroyed || res.writableEnded) return;
        throw error;
      } finally {
        res.removeListener?.('close', onClose);
        req.removeListener?.('aborted', onAborted);
      }
    } catch (error) {
      if (res.destroyed || res.writableEnded) return;
      sendJson(res, Number(error.status) || 502, { error: error.message || 'Image processing failed' });
    }
  };
  const server = createServer((req, res) => {
    activeHandlers.add(req);
    void handleRequest(req, res).catch(error => sendJson(res, Number(error.status) || 500, { error: error.message || '请求失败' })).finally(() => activeHandlers.delete(req));
  });
  // 生图排队与流式连接可能超过 Node HTTP 默认 300s requestTimeout，由业务超时和读体超时分别约束。
  server.requestTimeout = 0;
  let agentWarmupTimer = null;
  let thumbReconcileTimer = null;
  let historyIndexTimer = null;
  server.on('close', () => {
    clearTimeout(agentWarmupTimer);
    clearTimeout(thumbReconcileTimer);
    clearTimeout(historyIndexTimer);
    void artistSamples.close();
    generationJobs.close();
    void imageTagger.pauseDownload();
    styleCollector.shutdown();
    proxyAgent?.close().catch(() => {});
    longWaitDirectAgent?.close().catch(() => {});
    void webLoginOrchestrator.shutdown?.();
  });
  // close 可能等待 SSE 连接，先同步结束监听再进入 HTTP 关闭流程。
  const closeServer = server.close.bind(server);
  server.close = (...args) => { artistSamples.close(); generationJobs.close(); void imageTagger.pauseDownload(); styleCollector.shutdown(); cache.flushIndexWrite?.(); workerLoopbackAgent.destroy(); for (const subscriber of collectorSubscribers) subscriber.end(); return closeServer(...args); };
  const exitCollector = () => styleCollector.shutdown();
  process.once('exit', exitCollector);
  server.once('close', () => process.off('exit', exitCollector));

  server.on('upgrade', (req, socket, head) => {
    if (updating) return socket.destroy();
    const upstream = connectSocket(workerPort, '127.0.0.1', () => {
      upstream.write(`${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`);
      for (let i = 0; i < req.rawHeaders.length; i += 2) upstream.write(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`);
      upstream.write('\r\n');
      if (head.length) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
  });

  server.prepareStorageSwitch = () => {
    const otherRequest = req => !String(req.url).startsWith('/api/local-maintenance/storage');
    const writingHandler = req => otherRequest(req) && !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (tasks.size || [...activeWrites].some(otherRequest) || [...activeHandlers].some(writingHandler) || localBackupService.status.running || promptAgentInstance?.activeAgents.size || promptAgentInstance?.startingAgents.size
      || styleCollector.run || imageTagger.busy || imageTagger.changing || imageTagger.download || artistSamples.busy() || stChatu8Bridge.historySyncPromise || stBaiBaiBridge.historySyncPromise || historyIndexStatus.running || cache.activeJobs) {
      throw new Error('请先结束生成、助手、收集、备份、模型或词库任务，再切换存储位置');
    }
    updating = true;
  };
  server.prepareUpdate = () => {
    if (tasks.size || activeWrites.size || activeHandlers.size || localBackupService.status.running || promptAgentInstance?.activeAgents.size || promptAgentInstance?.startingAgents.size
      || styleCollector.run || imageTagger.busy || imageTagger.changing || imageTagger.download || artistSamples.busy() || stChatu8Bridge.historySyncPromise || stBaiBaiBridge.historySyncPromise || historyIndexStatus.running) {
      throw new Error('生成、Agent、收集、备份或数据写入仍在进行，请完成并关闭收集模式后再安装');
    }
    updating = true;
  };
  server.cancelUpdate = () => { updating = false; };

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', resolve);
  });
  // 就绪后后台静默预热创作助手与对账缩略图孤儿文件；历史缩略图预热延迟 35 秒，避免抢占启动资源。
  agentWarmupTimer = setTimeout(() => { void ensurePromptAgent().catch(() => {}); }, 3_000);
  agentWarmupTimer.unref?.();
  thumbReconcileTimer = setTimeout(() => { void cache.reconcileDisk().catch(() => {}); }, 8_000);
  thumbReconcileTimer.unref?.();
  historyIndexTimer = setTimeout(() => void buildHistoryIndex(), 35_000);
  historyIndexTimer.unref?.();
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const server = await createMediaGateway({
    port: Number(process.env.NAI_GATEWAY_PORT || 3000),
    workerPort: Number(process.env.NAI_WORKER_PORT || 3001),
    lanSecret: process.env.NAI_LAN_SECRET || '',
  });
  console.log(`NAI Atelier media gateway listening on ${server.address().port}`);
}

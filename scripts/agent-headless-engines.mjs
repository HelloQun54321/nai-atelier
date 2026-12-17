import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import JSZip from 'jszip';
import { selectPurposeEntries } from '../services/promptPurposes.mjs';
import { createDefaultPromptLibraryTree, selectPromptLibraryDirectoryEntries } from '../services/promptLibraryTree.mjs';

const text = value => typeof value === 'string' ? value : value == null ? '' : String(value);
const clamp = (value, min, max, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback;
};
const tenth = value => Math.round(value * 10) / 10;
export const normalizeRollArtistKey = tag => text(tag).trim().replaceAll('_', ' ').replace(/\s+/g, ' ').toLowerCase();

const listItems = value => Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : [];

/** 从 NovelAI ZIP 或裸 PNG/WebP 字节提取第一张生成图片。 */
async function unpackGeneratedImage(buffer, contentType = 'image/png') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 64) throw new Error('生图结果为空或格式异常');
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
    const zip = await JSZip.loadAsync(buffer);
    const entryName = Object.keys(zip.files).find(name => !zip.files[name].dir && /\.(?:png|webp|jpe?g)$/i.test(name));
    if (!entryName) throw new Error('NovelAI 返回的图片压缩包中未找到图像');
    const out = await zip.file(entryName).async('nodebuffer');
    const mimeType = /\.webp$/i.test(entryName) ? 'image/webp' : /\.jpe?g$/i.test(entryName) ? 'image/jpeg' : 'image/png';
    return { buffer: out, mimeType };
  }
  const mimeType = /image\/webp/i.test(contentType) ? 'image/webp' : /image\/jpe?g/i.test(contentType) ? 'image/jpeg' : 'image/png';
  return { buffer, mimeType };
}

/** 将 NovelAI 生图参数组装为 /api/nai/generate 标准载荷（兼容 V4/V4.5/V5）。 */
function buildNaiGeneratePayload({ prompt, negativePrompt = '', params = {}, characters = [] }) {
  const model = text(params.model || 'nai-diffusion-4-5-full').trim() || 'nai-diffusion-4-5-full';
  const width = Math.max(64, Math.min(2048, Math.round(Number(params.width) || 832)));
  const height = Math.max(64, Math.min(2048, Math.round(Number(params.height) || 1216)));
  const steps = Math.max(1, Math.min(50, Math.round(Number(params.steps) || 28)));
  const scale = Number.isFinite(Number(params.scale)) ? Number(params.scale) : 5;
  const sampler = text(params.sampler || 'k_euler_ancestral').trim() || 'k_euler_ancestral';
  const rawSeed = Number(params.seed);
  const seed = Number.isSafeInteger(rawSeed) && rawSeed > 0 ? rawSeed : Math.floor(Math.random() * 4_294_967_295) + 1;
  const activeChars = (Array.isArray(characters) ? characters : [])
    .filter(c => c && c.enabled !== false && (text(c.prompt).trim() || text(c.negativePrompt).trim()));
  const useV4 = /nai-diffusion-4|nai-diffusion-5/.test(model);
  const parameters = {
    params_version: 3,
    width,
    height,
    scale,
    sampler,
    steps,
    n_samples: 1,
    ucPreset: Number.isFinite(Number(params.ucPreset)) ? Number(params.ucPreset) : 4,
    qualityToggle: params.qualityToggle === true,
    sm: params.sm === true,
    sm_dyn: params.sm_dyn === true,
    dynamic_thresholding: params.decrisp === true,
    controlnet_strength: 1,
    legacy: false,
    add_original_image: true,
    cfg_rescale: Number.isFinite(Number(params.cfg_rescale)) ? Number(params.cfg_rescale) : 0,
    noise_schedule: text(params.noise_schedule || 'karras') || 'karras',
    seed,
    negative_prompt: text(negativePrompt),
  };
  if (useV4) {
    parameters.use_coords = activeChars.some(c => Number.isFinite(Number(c.x)) && Number.isFinite(Number(c.y)));
    parameters.v4_prompt = {
      caption: {
        base_caption: text(prompt),
        char_captions: activeChars.map(c => ({
          char_caption: text(c.prompt),
          centers: [{ x: clamp(c.x, 0, 1, 0.5), y: clamp(c.y, 0, 1, 0.5) }],
        })),
      },
      use_coords: parameters.use_coords,
      use_order: true,
    };
    parameters.v4_negative_prompt = {
      caption: {
        base_caption: text(negativePrompt),
        char_captions: activeChars.map(c => ({
          char_caption: text(c.negativePrompt),
          centers: [{ x: clamp(c.x, 0, 1, 0.5), y: clamp(c.y, 0, 1, 0.5) }],
        })),
      },
      legacy_uc: false,
    };
  }
  return {
    payload: { input: text(prompt), model, action: 'generate', parameters },
    usedParams: { ...params, model, width, height, steps, scale, sampler, seed, ...(activeChars.length ? { characters: activeChars } : {}) },
  };
}

/** 通过本地网关无头生图并落盘到生成历史，返回保存后的历史条目。 */
export async function generateAndSaveHistoryHeadless({
  project,
  readProject,
  prompt,
  negativePrompt = '',
  params = {},
  characters = [],
  sourceChainId = '',
  sourceChainName = '',
  modules = [],
  signal,
}) {
  if (!project?.requestGatewayJson) throw new Error('本地网关服务不可用，无法执行后端无头生图');
  const { payload, usedParams } = buildNaiGeneratePayload({ prompt, negativePrompt, params, characters });
  const raw = await project.requestGatewayJson('/api/nai/generate', {
    method: 'POST',
    body: payload,
    responseType: 'buffer',
    timeoutMs: 300_000,
    signal,
  });
  const { buffer, mimeType } = await unpackGeneratedImage(raw?.buffer, raw?.contentType);
  const dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
  const historyBody = {
    imageUrl: dataUrl,
    prompt: text(prompt),
    negativePrompt: text(negativePrompt),
    params: usedParams,
    sourceChainId: text(sourceChainId),
    sourceChainName: text(sourceChainName),
    modules: Array.isArray(modules) ? modules : [],
  };
  const saved = await readProject('/api/local-history', { method: 'POST', body: historyBody });
  const item = saved?.item || saved;
  return {
    historyId: text(item?.id || saved?.id),
    imageUrl: text(item?.imageUrl || ''),
    seed: usedParams.seed,
    item,
  };
}

/* ============================================================================
 * 1. 图片后处理（导演工具 / 独立 2× 放大）后端直调
 * ============================================================================ */

export async function executeBackendPostprocess({
  project,
  readProject,
  action,
  reqType,
  historyId,
  defry,
  prompt,
  saveToHistory = true,
  applyToBaseImage = false,
  runClientCommand,
  changed,
  signal,
}) {
  if (!project?.requestGatewayJson) throw new Error('电脑本地网关服务不可用，请确认桌面/本机网关已启动');
  const targetHistoryId = text(historyId).trim().slice(0, 200);
  if (!targetHistoryId) throw new Error('后端图片后处理需要提供目标 historyId');
  const detailResp = await readProject(`/api/local-history/${encodeURIComponent(targetHistoryId)}`);
  const sourceItem = detailResp?.item || detailResp || {};

  if (action === 'upscale') {
    const raw = await project.requestGatewayJson('/api/nai/upscale', {
      method: 'POST',
      body: { historyId: targetHistoryId },
      responseType: 'buffer',
      timeoutMs: 300_000,
      signal,
    });
    const { buffer, mimeType } = await unpackGeneratedImage(raw?.buffer, raw?.contentType);
    const dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
    let savedHistoryId = '';
    if (saveToHistory !== false) {
      const saved = await readProject('/api/local-history', {
        method: 'POST',
        body: {
          imageUrl: dataUrl,
          prompt: text(sourceItem.prompt || ''),
          negativePrompt: text(sourceItem.negativePrompt || ''),
          params: { ...(sourceItem.params || {}), width: (Number(sourceItem.params?.width) || 832) * 2, height: (Number(sourceItem.params?.height) || 1216) * 2 },
          sourceChainId: text(sourceItem.sourceChainId || 'upscale'),
          sourceChainName: sourceItem.sourceChainName ? `${sourceItem.sourceChainName} · 2× 放大` : '2× 独立放大',
        },
      });
      savedHistoryId = text(saved?.item?.id || saved?.id);
      if (savedHistoryId) changed?.('history');
    }
    let applied = false;
    if (applyToBaseImage && runClientCommand) {
      try {
        await runClientCommand('apply_base_image', { imageUrl: dataUrl, source: 'director' });
        applied = true;
      } catch { /* 页面未挂载实验室时不阻塞后端结果 */ }
    }
    return {
      ok: true,
      action: 'upscale',
      sourceHistoryId: targetHistoryId,
      ...(savedHistoryId ? { historyId: savedHistoryId } : {}),
      byteLength: buffer.length,
      appliedToBaseImage: applied,
    };
  }

  if (action === 'director_tool') {
    const validTypes = new Set(['bg-removal', 'lineart', 'sketch', 'declutter', 'colorize', 'emotion']);
    if (!validTypes.has(reqType)) throw new Error('导演工具必须指定有效 reqType（bg-removal/lineart/sketch/declutter/colorize/emotion）');
    const width = Number(sourceItem?.params?.width) || 832;
    const height = Number(sourceItem?.params?.height) || 1216;
    const payload = await project.requestGatewayJson('/api/nai/augment', {
      method: 'POST',
      body: {
        req_type: reqType,
        historyId: targetHistoryId,
        width,
        height,
        ...(defry !== undefined ? { defry: Math.round(clamp(defry, 0, 5, 0)) } : {}),
        ...(typeof prompt === 'string' ? { prompt: text(prompt).slice(0, 2000) } : {}),
      },
      timeoutMs: 300_000,
      signal,
    });
    const images = Array.isArray(payload?.images) ? payload.images : [];
    const savedHistoryIds = [];
    if (saveToHistory !== false) {
      for (const img of images) {
        if (!img?.dataUrl) continue;
        const saved = await readProject('/api/local-history', {
          method: 'POST',
          body: {
            imageUrl: img.dataUrl,
            prompt: text(prompt || sourceItem.prompt || ''),
            negativePrompt: text(sourceItem.negativePrompt || ''),
            params: { ...(sourceItem.params || {}), width, height },
            sourceChainId: text(sourceItem.sourceChainId || `director:${reqType}`),
            sourceChainName: `${sourceItem.sourceChainName || '导演工具'} · ${reqType}`,
          },
        });
        const hid = text(saved?.item?.id || saved?.id);
        if (hid) savedHistoryIds.push(hid);
      }
      if (savedHistoryIds.length) changed?.('history');
    }
    let applied = false;
    if (applyToBaseImage && images[0]?.dataUrl && runClientCommand) {
      try {
        await runClientCommand('apply_base_image', { imageUrl: images[0].dataUrl, source: 'director' });
        applied = true;
      } catch { /* 页面未挂载时不阻塞 */ }
    }
    return {
      ok: true,
      action: 'director_tool',
      reqType,
      sourceHistoryId: targetHistoryId,
      imageCount: images.length,
      ...(savedHistoryIds.length ? { historyId: savedHistoryIds[0], historyIds: savedHistoryIds } : {}),
      appliedToBaseImage: applied,
    };
  }

  throw new Error('不支持的后端图片后处理操作');
}

/* ============================================================================
 * 2. 画师收藏后端直调（直接操作 /api/inspirations，不经前端）
 * ============================================================================ */

async function fetchAllInspirations(readProject) {
  const all = [];
  let offset = 0;
  for (let page = 0; page < 50; page++) {
    const res = await readProject(`/api/inspirations?limit=200&offset=${offset}&includeArchived=1`);
    const items = listItems(res);
    all.push(...items);
    if (items.length < 200) break;
    offset += items.length;
  }
  return all;
}

export async function listArtistFavoritesBackend(readProject) {
  const items = await fetchAllInspirations(readProject);
  const favorites = items
    .filter(item => !item.archived && item.sourceType === 'artist')
    .map(item => ({ id: item.id, tag: item.sourceId || item.title, title: item.title }));
  return { count: favorites.length, items: favorites };
}

export async function setArtistFavoriteBackend(readProject, tag, favorite, changed) {
  const cleanTag = text(tag).trim();
  const key = normalizeRollArtistKey(cleanTag);
  if (!key) throw new Error('画师 tag 不能为空');
  const items = await fetchAllInspirations(readProject);
  const matched = items.filter(item => item.sourceType === 'artist' && normalizeRollArtistKey(item.sourceId || item.title) === key);

  if (!favorite) {
    const active = matched.filter(item => !item.archived);
    for (const item of active) {
      await readProject(`/api/inspirations/${encodeURIComponent(item.id)}`, { method: 'PUT', body: { archived: true } });
    }
    if (active.length) changed?.('inspirations');
    return { ok: true, action: 'remove', tag: cleanTag, updated: active.length };
  }

  const alreadyActive = matched.find(item => !item.archived);
  if (alreadyActive) return { ok: true, action: 'add', tag: cleanTag, id: alreadyActive.id, existing: true };

  const archivedItem = matched.find(item => item.archived);
  if (archivedItem) {
    await readProject(`/api/inspirations/${encodeURIComponent(archivedItem.id)}`, { method: 'PUT', body: { archived: false } });
    changed?.('inspirations');
    return { ok: true, action: 'add', tag: cleanTag, id: archivedItem.id, restored: true };
  }

  // 尝试匹配用户私人样张封面；没有时退回纯 Tag 收藏。
  let imageUrl = '';
  try {
    const sampleData = await readProject('/api/artist-sample-data');
    const own = (sampleData?.samples || []).find(s => normalizeRollArtistKey(s?.tag) === key && s?.imageUrl);
    if (own?.imageUrl) imageUrl = own.imageUrl;
  } catch { /* 忽略样张查询失败 */ }

  const created = await readProject('/api/inspirations', {
    method: 'POST',
    body: {
      title: cleanTag,
      prompt: `artist:${cleanTag}`,
      negativePrompt: '',
      sourceType: 'artist',
      sourceId: cleanTag,
      imageUrl,
      tags: [],
    },
  });
  changed?.('inspirations');
  return { ok: true, action: 'add', tag: cleanTag, id: created?.item?.id || created?.id || '' };
}

/* ============================================================================
 * 3. 本机文件直导 & 项目数据直出（彻底取代 DOM <input type="file"> 注入与 Blob 劫持）
 * ============================================================================ */

export async function importLocalFilesBackend({
  localImages,
  localScope,
  readProject,
  paths = [],
  directory = '',
  target = 'auto',
  changed,
}) {
  const fileList = directory
    ? await localImages.listDirectoryFilePaths(localScope, directory)
    : paths.map(p => ({ path: p, name: p.split(/[\\/]/).pop() || 'file' }));
  if (!fileList.length) throw new Error('没有可导入的本机创作文件');
  if (fileList.length > 200) throw new Error('单次最多导入 200 个文件');

  const imported = [];
  const failed = [];
  const changedScopes = new Set();

  for (const entry of fileList) {
    const ext = extname(entry.name || entry.path).toLowerCase();
    try {
      const fileData = await localImages.readFile(localScope, entry.path);
      const buf = fileData.buffer;
      if (ext === '.naiv4vibe' || ext === '.naiv4vibebundle') {
        const res = await readProject('/api/vibes/import', { method: 'POST', body: { fileText: buf.toString('utf8') } });
        const items = Array.isArray(res?.items) ? res.items : (res?.item ? [res.item] : []);
        for (const vibe of items) {
          imported.push({ path: entry.path, kind: 'vibe', id: vibe?.id || '', name: vibe?.name || entry.name });
        }
        changedScopes.add('vibes');
      } else if (ext === '.naia' || ext === '.json') {
        const parsed = JSON.parse(buf.toString('utf8'));
        const list = Array.isArray(parsed) ? parsed
          : Array.isArray(parsed?.chains) ? parsed.chains
            : Array.isArray(parsed?.items) ? parsed.items
              : (parsed && typeof parsed === 'object' ? [parsed] : []);
        if (!list.length) throw new Error('JSON 文件中未找到可导入条目');
        for (const item of list.slice(0, 200)) {
          if (!item || typeof item !== 'object') continue;
          const res = await readProject('/api/chains', {
            method: 'POST',
            body: {
              ...item,
              id: undefined,
              name: text(item.name || entry.name.replace(/\.[^.]+$/, '')).slice(0, 120),
              type: item.type || (target === 'character' ? 'character' : target === 'prompt' ? 'prompt' : 'style'),
            },
          });
          imported.push({ path: entry.path, kind: 'chain', id: res?.item?.id || res?.id || '', name: item.name || entry.name });
        }
        changedScopes.add('chains');
      } else if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
        const mimeType = ext === '.webp' ? 'image/webp' : (ext === '.jpg' || ext === '.jpeg') ? 'image/jpeg' : 'image/png';
        const imageData = `data:${mimeType};base64,${buf.toString('base64')}`;
        const baseName = entry.name.replace(/\.[^.]+$/, '').slice(0, 100) || `导入素材 ${Date.now()}`;
        if (target === 'vibe') {
          const res = await readProject('/api/vibes', { method: 'POST', body: { name: baseName, imageData } });
          imported.push({ path: entry.path, kind: 'vibe', id: res?.item?.id || res?.id || '', name: baseName });
          changedScopes.add('vibes');
        } else if (target === 'reference') {
          const res = await readProject('/api/character-references', { method: 'POST', body: { name: baseName, imageData } });
          imported.push({ path: entry.path, kind: 'reference', id: res?.item?.id || res?.id || '', name: baseName });
          changedScopes.add('character_references');
        } else {
          const res = await readProject('/api/inspirations', {
            method: 'POST',
            body: { title: baseName, imageUrl: imageData, sourceType: 'upload', prompt: '', negativePrompt: '', tags: [] },
          });
          imported.push({ path: entry.path, kind: 'inspiration', id: res?.item?.id || res?.id || '', name: baseName });
          changedScopes.add('inspirations');
        }
      } else {
        throw new Error(`不支持的文件格式：${ext || '未知'}`);
      }
    } catch (error) {
      failed.push({ path: entry.path, error: error instanceof Error ? error.message : '导入失败' });
    }
  }

  for (const scope of changedScopes) changed?.(scope);
  return {
    ok: failed.length === 0,
    requestedCount: fileList.length,
    importedCount: imported.length,
    failedCount: failed.length,
    imported: imported.slice(0, 50),
    failed: failed.slice(0, 30),
  };
}

export async function exportProjectToFolderBackend({
  localImages,
  localScope,
  readProject,
  kind,
  ids = [],
  directory,
  filename,
  operationId,
}) {
  if (kind === 'chains') {
    const query = ids.length ? `?ids=${encodeURIComponent(ids.join(','))}` : '';
    const data = await readProject(`/api/chains/export${query}`);
    const outName = text(filename).trim() || `atelier-chains-${Date.now()}.json`;
    const safeName = /\.json$/i.test(outName) ? outName : `${outName.replace(/\.[^.]+$/, '')}.json`;
    const buffer = Buffer.from(JSON.stringify(data, null, 2), 'utf8');
    return localImages.save(localScope, directory, safeName, buffer, operationId, 'application/json');
  }
  if (kind === 'vibes') {
    const slots = [];
    for (const id of ids.slice(0, 16)) {
      const resp = await readProject(`/api/vibes/${encodeURIComponent(id)}`);
      const item = resp?.item || resp;
      const enc = item?.encodings?.[0];
      if (item?.id && enc?.id) slots.push({ vibeId: item.id, encodingId: enc.id, strength: item.defaultStrength ?? 0.6, informationExtracted: enc.informationExtracted ?? 1 });
    }
    if (!slots.length) throw new Error('没有可导出的已编码 Vibe 资产');
    const res = await readProject('/api/vibes/export', { method: 'POST', body: { slots } });
    const isBundle = slots.length > 1 || res?.identifier === 'novelai-vibe-transfer-bundle';
    const suffix = isBundle ? '.naiv4vibebundle' : '.naiv4vibe';
    const outName = text(filename).trim() || `atelier-vibes-${Date.now()}${suffix}`;
    const safeName = outName.toLowerCase().endsWith(suffix) ? outName : `${outName.replace(/\.[^.]+$/, '')}${suffix}`;
    const buffer = Buffer.from(JSON.stringify(res, null, 2), 'utf8');
    return localImages.save(localScope, directory, safeName, buffer, operationId, 'application/json');
  }
  throw new Error('不支持的项目导出类型（支持 chains / vibes；图片导出请用 action: save_image）');
}

/* ============================================================================
 * 4. 一键内容 Roll 后端无头引擎（与 services/contentRollDraw.ts 同源算法）
 * ============================================================================ */

function hashSeed(seed) {
  const s = text(seed || 'r0').trim() || 'r0';
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function createRng(seed) {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function runHeadlessContentRoll({
  readProject,
  action = 'draw',
  seed,
  purposes,
  directoryIds,
  locks = {},
  avoid = {},
  saveName,
  changed,
}) {
  const [chainsRaw, dirRes] = await Promise.all([
    readProject('/api/chains'),
    readProject('/api/prompt-library/directories').catch(() => null),
  ]);
  const allChains = listItems(chainsRaw);
  const tree = dirRes?.tree || createDefaultPromptLibraryTree();
  const promptItems = allChains.filter(c => c && !c.archived);

  const effectiveSeed = text(seed).trim() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const targetPurposes = Array.isArray(purposes) && purposes.length
    ? purposes.map(p => text(p).trim()).filter(Boolean)
    : ['appearance', 'clothing', 'pose', 'expression', 'place', 'atmosphere', 'camera'];

  const picks = {};
  const lockedMap = locks && typeof locks === 'object' ? locks : {};
  const avoidMap = avoid && typeof avoid === 'object' ? avoid : {};

  if (Array.isArray(directoryIds) && directoryIds.length) {
    for (const dirId of directoryIds) {
      const pool = selectPromptLibraryDirectoryEntries(promptItems, tree, dirId)
        .filter(c => (c.polarity || 'positive') !== 'negative')
        .sort((a, b) => text(a.id).localeCompare(text(b.id)));
      const lockedId = text(lockedMap[dirId]).trim();
      const lockedItem = lockedId ? pool.find(c => c.id === lockedId) : null;
      if (lockedItem) {
        picks[dirId] = { id: lockedItem.id, name: lockedItem.name, text: text(lockedItem.basePrompt || lockedItem.prompt), locked: true, poolSize: pool.length };
        continue;
      }
      const skip = avoidMap[dirId] ? pool.filter(c => c.id !== avoidMap[dirId]) : pool;
      const usable = skip.length ? skip : pool;
      if (!usable.length) { picks[dirId] = { id: '', name: '', text: '', locked: false, poolSize: 0, reason: 'empty' }; continue; }
      const rng = createRng(`${effectiveSeed}#${dirId}`);
      const chosen = usable[Math.floor(rng() * usable.length)];
      picks[dirId] = { id: chosen.id, name: chosen.name, text: text(chosen.basePrompt || chosen.prompt), locked: false, poolSize: pool.length };
    }
  } else {
    for (const purpose of targetPurposes) {
      const pool = selectPurposeEntries(promptItems, purpose, true, tree)
        .filter(c => (c.polarity || 'positive') !== 'negative')
        .sort((a, b) => text(a.id).localeCompare(text(b.id)));
      const lockedId = text(lockedMap[purpose]).trim();
      const lockedItem = lockedId ? pool.find(c => c.id === lockedId) : null;
      if (lockedItem) {
        picks[purpose] = { id: lockedItem.id, name: lockedItem.name, text: text(lockedItem.basePrompt || lockedItem.prompt), locked: true, poolSize: pool.length };
        continue;
      }
      const skip = avoidMap[purpose] ? pool.filter(c => c.id !== avoidMap[purpose]) : pool;
      const usable = skip.length ? skip : pool;
      if (!usable.length) { picks[purpose] = { id: '', name: '', text: '', locked: false, poolSize: 0, reason: 'empty' }; continue; }
      const rng = createRng(`${effectiveSeed}#${purpose}`);
      const chosen = usable[Math.floor(rng() * usable.length)];
      picks[purpose] = { id: chosen.id, name: chosen.name, text: text(chosen.basePrompt || chosen.prompt), locked: false, poolSize: pool.length };
    }
  }

  const mergedPrompt = Object.values(picks).map(row => text(row.text).trim()).filter(Boolean).join(', ');
  let savedCombo = null;
  if (action === 'save_combination') {
    const comboName = text(saveName).trim().slice(0, 120) || `随机组合 ${effectiveSeed.slice(0, 8)}`;
    const res = await readProject('/api/chains', {
      method: 'POST',
      body: {
        name: comboName,
        type: 'content_roll',
        basePrompt: mergedPrompt,
        negativePrompt: '',
        description: `无头内容 Roll（seed: ${effectiveSeed}）`,
        params: { _contentRoll: { seed: effectiveSeed, picks } },
      },
    });
    savedCombo = res?.item || res;
    changed?.('chains');
  }

  return {
    headless: true,
    action,
    seed: effectiveSeed,
    picks,
    mergedPrompt,
    ...(savedCombo ? { savedCombinationId: savedCombo.id, savedCombinationName: savedCombo.name } : {}),
  };
}

/* ============================================================================
 * 5. 画师样张后端无头生成引擎
 * ============================================================================ */

export async function generateArtistSampleHeadless({
  project,
  readProject,
  tag,
  pack = 'v45',
  regenerate = false,
  changed,
  signal,
}) {
  const cleanTag = text(tag).trim().slice(0, 200);
  if (!cleanTag) throw new Error('请提供画师 Tag');
  const samplePack = pack === 'v5' ? 'v5' : 'v45';
  const data = await readProject('/api/artist-sample-data');
  const template = data?.templates?.[samplePack];
  if (!template || typeof template.prompt !== 'string') {
    throw new Error(`尚未保存 ${samplePack} 画师样张模板，请先通过 manage_artists(action: "save_sample_template") 或设置保存模板`);
  }
  const existing = (data?.samples || []).filter(s => s?.pack === samplePack && normalizeRollArtistKey(s?.tag) === normalizeRollArtistKey(cleanTag));
  if (existing.length && !regenerate) {
    return {
      ok: true,
      skipped: true,
      tag: cleanTag,
      pack: samplePack,
      existingCount: existing.length,
      sampleId: existing[0].id,
      note: '该画师已有样张；如需重新生成请传 regenerate=true。',
    };
  }

  const artistExpr = cleanTag.startsWith('artist:') ? cleanTag : `artist:${cleanTag}`;
  const replacedPrompt = template.prompt.includes('{artist}')
    ? template.prompt.replaceAll('{artist}', artistExpr)
    : `${artistExpr}, ${template.prompt}`;
  const targetUuid = randomUUID();
  const marker = {
    id: `artist-sample-target:${targetUuid}`,
    name: '画师样张',
    content: JSON.stringify({ id: targetUuid, tag: cleanTag, pack: samplePack }),
    isActive: false,
    position: 'post',
  };
  const characters = template.characterPrompt
    ? [{ id: 'char-1', prompt: text(template.characterPrompt), negativePrompt: '', enabled: true, x: 0.5, y: 0.5 }]
    : [];

  const result = await generateAndSaveHistoryHeadless({
    project,
    readProject,
    prompt: replacedPrompt,
    negativePrompt: text(template.negativePrompt || ''),
    params: template.params || {},
    characters,
    sourceChainId: `artist-sample:${samplePack}:${encodeURIComponent(cleanTag)}`,
    sourceChainName: `画师样张 · ${cleanTag}`,
    modules: [marker],
    signal,
  });

  changed?.('history');
  changed?.('artist_samples');
  return {
    ok: true,
    tag: cleanTag,
    pack: samplePack,
    historyId: result.historyId,
    sampleId: `sample-${samplePack}-${result.historyId}`,
    imageUrl: result.imageUrl,
    seed: result.seed,
  };
}

/* ============================================================================
 * 6. Style Roll 串后端无头引擎（含单轮抽取、补齐生成、保存风格串、后台连续 Roll）
 * ============================================================================ */

const ROLL_MAX_CANDIDATES = 2000;
const ROLL_SERIES_STOP_LABELS = {
  user_stop: '已手动停止连续 Roll',
  max_rounds: '已达到设定的最大轮数',
  opus_percent: '已达到 Opus 额度百分比停止线',
  points: '已达到点数停止线',
  record_full: '当前 Roll 记录候选数已接近上限',
  generation_error: '生图出错，已按规则立即停止',
  aborted: '连续 Roll 已中断',
};

function formatRollCandidateStyle(tags) {
  return (Array.isArray(tags) ? tags : [])
    .map(item => {
      const w = tenth(Number(item.weight) || 1);
      const rawTag = text(item.tag).trim();
      const artistTag = /^artists?:/i.test(rawTag) ? rawTag : `artist:${rawTag}`;
      return Math.abs(w - 1) < 1e-6 ? artistTag : `${w}::${artistTag}::`;
    })
    .join(', ');
}

function assembleRollPrompt(template, candidate) {
  const styleText = formatRollCandidateStyle(candidate.tags);
  const base = text(template?.prompt || '{style}');
  const prompt = base.includes('{style}') ? base.replaceAll('{style}', styleText) : [base, styleText].filter(Boolean).join(', ');
  const characters = Array.isArray(template?.characters) && template.characters.length
    ? template.characters
    : (text(template?.characterPrompt).trim()
      ? [{ id: 'char-1', prompt: text(template.characterPrompt), negativePrompt: '', enabled: true, x: 0.5, y: 0.5 }]
      : []);
  return {
    prompt,
    negativePrompt: text(template?.negativePrompt || ''),
    params: template?.params || {},
    characters,
  };
}

function pickWeighted(items, weights) {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return items[Math.floor(Math.random() * items.length)];
  let cursor = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    cursor -= weights[i];
    if (cursor <= 0) return items[i];
  }
  return items[items.length - 1];
}

function rollCandidatesHeadless(experiment, poolTags, count, { blockedSet, preferredSet }) {
  const rules = experiment.rules || { minArtists: 4, maxArtists: 4, minWeight: 0.7, maxWeight: 1.4 };
  const minArtists = Math.max(1, Math.min(16, Math.round(Number(rules.minArtists) || 4)));
  const maxArtists = Math.max(minArtists, Math.min(16, Math.round(Number(rules.maxArtists) || minArtists)));
  const minWeight = clamp(rules.minWeight, 0.1, 3, 0.7);
  const maxWeight = Math.max(minWeight, clamp(rules.maxWeight, 0.1, 3, 1.4));
  const preferredMultiplier = clamp(rules.preferredMultiplier, 1, 20, 1);
  const preferredMin = Math.max(0, Math.round(Number(rules.preferredMinArtists) || 0));
  const preferredOnly = rules.preferredOnly === true;

  const excluded = new Set([...blockedSet]);
  const locked = [];
  const fixedPins = new Set((experiment.pinnedArtists || []).map(normalizeRollArtistKey).filter(Boolean));
  for (const a of (experiment.artists || [])) {
    const k = normalizeRollArtistKey(a.tag);
    if (!k) continue;
    if (a.excluded) excluded.add(k);
    else if (a.locked) locked.push({ tag: a.tag, weight: tenth(clamp(a.weight, 0.1, 3, 1)), key: k });
  }
  for (const pinTag of (experiment.pinnedArtists || [])) {
    const k = normalizeRollArtistKey(pinTag);
    if (k && !excluded.has(k) && !locked.some(l => l.key === k)) {
      locked.push({ tag: pinTag, weight: 1, key: k });
    }
  }

  const sourceCounts = new Map();
  if (experiment.chainArtistSource?.artists?.length) {
    for (const entry of experiment.chainArtistSource.artists) {
      const k = normalizeRollArtistKey(entry.tag);
      if (k) sourceCounts.set(k, Math.max(1, Number(entry.count) || 1));
    }
  }

  const rawPool = experiment.chainArtistSource?.artists?.length
    ? experiment.chainArtistSource.artists.map(a => a.tag)
    : poolTags;
  const dedupedPool = [];
  const seenPool = new Set(locked.map(l => l.key));
  for (const tag of rawPool) {
    const k = normalizeRollArtistKey(tag);
    if (!k || excluded.has(k) || seenPool.has(k)) continue;
    if (preferredOnly && !preferredSet.has(k)) continue;
    seenPool.add(k);
    dedupedPool.push({ tag, key: k, preferred: preferredSet.has(k) });
  }

  const neededSlots = Math.max(0, minArtists - locked.length);
  if (preferredOnly && dedupedPool.length < neededSlots) {
    throw new Error(`已开启「只抽取收藏画师」，但可用收藏画师池仅 ${dedupedPool.length} 位，不足单串最少画师数 ${neededSlots}，已停止抽取`);
  }
  if (dedupedPool.length < neededSlots) {
    throw new Error(`可用画师池不足（仅 ${dedupedPool.length} 位，至少需要 ${neededSlots} 位）`);
  }

  const recentCounts = new Map();
  if (rules.repeatCooldown === 'recent' || rules.repeatCooldown === 'round') {
    const recentRounds = (experiment.rounds || []).slice(rules.repeatCooldown === 'recent' ? -2 : -1);
    const recentIds = new Set(recentRounds.flatMap(r => r.candidateIds || []));
    for (const c of (experiment.candidates || [])) {
      if (!recentIds.has(c.id)) continue;
      for (const t of (c.tags || [])) {
        const k = normalizeRollArtistKey(t.tag);
        recentCounts.set(k, (recentCounts.get(k) || 0) + 1);
      }
    }
  }

  const existingKeys = new Set((experiment.candidates || []).map(c =>
    (c.tags || []).map(t => rules.dedupeByArtists ? normalizeRollArtistKey(t.tag) : `${normalizeRollArtistKey(t.tag)}:${tenth(t.weight)}`).sort().join('|'),
  ));

  const added = [];
  const roundCounts = new Map();
  for (let i = 0; i < count; i++) {
    let chosenCandidate = null;
    for (let attempt = 0; attempt < 24; attempt++) {
      const targetSize = minArtists + Math.floor(Math.random() * (maxArtists - minArtists + 1));
      const freeNeed = Math.max(0, targetSize - locked.length);
      const picked = locked.map(l => ({
        tag: l.tag,
        weight: fixedPins.has(l.key) ? tenth(minWeight + Math.random() * (maxWeight - minWeight)) : l.weight,
      }));
      const remaining = dedupedPool.slice();
      let prefNeeded = Math.max(0, preferredMin - picked.filter(p => preferredSet.has(normalizeRollArtistKey(p.tag))).length);
      for (let slot = 0; slot < freeNeed && remaining.length > 0; slot++) {
        const candidatesForSlot = prefNeeded > 0 && remaining.some(item => item.preferred)
          ? remaining.filter(item => item.preferred)
          : remaining;
        const weights = candidatesForSlot.map(item => {
          const src = sourceCounts.get(item.key) || 1;
          const srcWeight = rules.sourceWeightMode === 'uniform' ? 1 : rules.sourceWeightMode === 'linear' ? src : Math.sqrt(src);
          const prefWeight = item.preferred ? preferredMultiplier : 1;
          const cooldownHits = (recentCounts.get(item.key) || 0) + (roundCounts.get(item.key) || 0);
          const coolWeight = rules.repeatCooldown && rules.repeatCooldown !== 'off' ? 1 / (1 + cooldownHits * 0.85) : 1;
          return Math.max(0.01, srcWeight * prefWeight * coolWeight);
        });
        const item = pickWeighted(candidatesForSlot, weights);
        const idx = remaining.indexOf(item);
        if (idx >= 0) remaining.splice(idx, 1);
        if (item.preferred && prefNeeded > 0) prefNeeded--;
        const weight = tenth(minWeight + Math.random() * (maxWeight - minWeight));
        picked.push({ tag: item.tag, weight });
      }
      const sig = picked.map(t => rules.dedupeByArtists ? normalizeRollArtistKey(t.tag) : `${normalizeRollArtistKey(t.tag)}:${tenth(t.weight)}`).sort().join('|');
      if (!existingKeys.has(sig) || attempt === 23) {
        existingKeys.add(sig);
        chosenCandidate = { id: randomUUID(), tags: picked, createdAt: Date.now(), archived: false };
        for (const t of picked) {
          const k = normalizeRollArtistKey(t.tag);
          roundCounts.set(k, (roundCounts.get(k) || 0) + 1);
        }
        break;
      }
    }
    if (chosenCandidate) added.push(chosenCandidate);
  }
  return added;
}

export class HeadlessStyleRollEngine {
  seriesByKey = new Map();

  getSeriesState(keyHash = 'default') {
    const entry = this.seriesByKey.get(keyHash);
    if (!entry) return { running: false, experimentId: '', rounds: 0, maxRounds: 0, stopAtPercent: 5, stopAtPoints: 0, stopReason: '', stopLabel: '', lastError: '', roundInFlight: false };
    return {
      running: entry.running,
      experimentId: entry.experimentId,
      rounds: entry.rounds,
      maxRounds: entry.maxRounds,
      stopAtPercent: entry.stopAtPercent,
      stopAtPoints: entry.stopAtPoints,
      stopReason: entry.stopReason,
      stopLabel: entry.stopReason ? (ROLL_SERIES_STOP_LABELS[entry.stopReason] || entry.stopReason) : '',
      lastError: entry.lastError,
      roundInFlight: entry.roundInFlight,
    };
  }

  stopSeries(keyHash = 'default', reason = 'user_stop') {
    const entry = this.seriesByKey.get(keyHash);
    if (!entry) return this.getSeriesState(keyHash);
    entry.running = false;
    entry.stopReason = entry.stopReason || reason;
    entry.controller?.abort(new Error(ROLL_SERIES_STOP_LABELS[reason] || '已停止连续 Roll'));
    return this.getSeriesState(keyHash);
  }

  async resolveExperiment(readProject, experimentId) {
    if (experimentId) {
      const res = await readProject(`/api/style-roll/${encodeURIComponent(experimentId)}`);
      const exp = res?.item || res;
      if (!exp?.id) throw new Error('找不到指定的 Roll 串记录');
      return exp;
    }
    const list = await readProject('/api/style-roll');
    const items = listItems(list).filter(item => !item.archived);
    if (!items.length) throw new Error('当前还没有 Roll 串记录，请先在 Roll 串创建记录');
    items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const latest = await readProject(`/api/style-roll/${encodeURIComponent(items[0].id)}`);
    return latest?.item || latest;
  }

  async loadPoolContext(readProject, searchTags, sampledOnly) {
    const [blockRes, favRes, sampleRes] = await Promise.all([
      readProject('/api/style-roll/blocklist').catch(() => ({ artists: [] })),
      listArtistFavoritesBackend(readProject).catch(() => ({ items: [] })),
      sampledOnly ? readProject('/api/artist-sample-data').catch(() => ({ samples: [] })) : Promise.resolve({ samples: [] }),
    ]);
    const rawBlocked = Array.isArray(blockRes?.artists) ? blockRes.artists : listItems(blockRes);
    const blockedSet = new Set(rawBlocked.map(item => normalizeRollArtistKey(typeof item === 'string' ? item : item?.tag)).filter(Boolean));
    const preferredSet = new Set((favRes?.items || []).map(item => normalizeRollArtistKey(item.tag)).filter(Boolean));
    let poolTags = [];
    if (sampledOnly && Array.isArray(sampleRes?.samples) && sampleRes.samples.length) {
      poolTags = [...new Set(sampleRes.samples.map(s => text(s?.tag).trim()).filter(Boolean))];
    } else if (searchTags) {
      try {
        const artistRows = await searchTags('artist:', 1000);
        poolTags = artistRows.map(r => text(r.tag || r.name).replace(/^artist:/i, '').trim()).filter(Boolean);
      } catch { /* 词库不可用时依赖收藏画师和记录自带画师 */ }
    }
    if (!poolTags.length) poolTags = [...preferredSet];
    return { blockedSet, preferredSet, poolTags };
  }

  async loadCandidateHistoryMap(readProject, experimentId) {
    const sourceId = `style-roll:${experimentId}`;
    const res = await readProject(`/api/local-history?sourceChainId=${encodeURIComponent(sourceId)}&limit=1000`).catch(() => ({ items: [] }));
    const map = new Map();
    for (const item of listItems(res)) {
      const marker = (item.modules || []).find(m => typeof m?.id === 'string' && m.id.startsWith('roll-candidate:'));
      const candidateId = marker ? marker.id.slice('roll-candidate:'.length) : text(item?.params?._rollCandidateId || '');
      if (candidateId && !map.has(candidateId)) map.set(candidateId, item);
    }
    return map;
  }

  async runRound({ project, readProject, searchTags, experimentId, count = 1, generate = true, sampledOnly, changed, signal }) {
    const experiment = await this.resolveExperiment(readProject, experimentId);
    const requested = Math.max(1, Math.min(24, Math.floor(Number(count) || 1)));
    if ((experiment.candidates?.length || 0) + requested > ROLL_MAX_CANDIDATES) {
      throw new Error(ROLL_SERIES_STOP_LABELS.record_full);
    }
    const useSampled = typeof sampledOnly === 'boolean' ? sampledOnly : experiment.sampledOnly === true;
    const { blockedSet, preferredSet, poolTags } = await this.loadPoolContext(readProject, searchTags, useSampled);
    const added = rollCandidatesHeadless(experiment, poolTags, requested, { blockedSet, preferredSet });
    const round = {
      id: randomUUID(),
      candidateIds: added.map(c => c.id),
      createdAt: Date.now(),
      snapshot: {
        rules: { ...(experiment.rules || {}) },
        pinnedArtists: [...(experiment.pinnedArtists || [])],
        ...(useSampled ? { sampledOnly: true } : {}),
      },
    };
    const nextExperiment = {
      ...experiment,
      candidates: [...(experiment.candidates || []), ...added],
      rounds: [...(experiment.rounds || []), round],
      updatedAt: Date.now(),
    };
    const savedResp = await readProject(`/api/style-roll/${encodeURIComponent(experiment.id)}`, { method: 'PUT', body: nextExperiment });
    const saved = savedResp?.item || savedResp || nextExperiment;
    changed?.('style_roll');

    const generatedHistoryIds = [];
    const errors = [];
    if (generate) {
      for (const candidate of added) {
        signal?.throwIfAborted();
        try {
          const built = assembleRollPrompt(saved.template, candidate);
          const gen = await generateAndSaveHistoryHeadless({
            project,
            readProject,
            ...built,
            sourceChainId: `style-roll:${saved.id}`,
            sourceChainName: `Roll · ${saved.name}`,
            modules: [{ id: `roll-candidate:${candidate.id}`, name: 'Roll 候选', content: JSON.stringify({ experimentId: saved.id, candidateId: candidate.id }), isActive: false, position: 'post' }],
            signal,
          });
          if (gen.historyId) generatedHistoryIds.push(gen.historyId);
        } catch (error) {
          errors.push({ candidateId: candidate.id, error: error instanceof Error ? error.message : '生图失败' });
          break; // 宪法红线：遇任何失败立即停下，绝不自动付费重试
        }
      }
      if (generatedHistoryIds.length) changed?.('history');
    }

    return {
      ok: errors.length === 0,
      headless: true,
      experimentId: saved.id,
      roundId: round.id,
      candidateIds: round.candidateIds,
      requestedCount: requested,
      generatedCount: generatedHistoryIds.length,
      historyIds: generatedHistoryIds,
      ...(errors.length ? { errors } : {}),
    };
  }

  async generatePending({ project, readProject, experimentId, ids, changed, signal }) {
    const experiment = await this.resolveExperiment(readProject, experimentId);
    const historyMap = await this.loadCandidateHistoryMap(readProject, experiment.id);
    const idFilter = Array.isArray(ids) && ids.length ? new Set(ids.map(String)) : null;
    const latestRound = (experiment.rounds || []).at(-1);
    const pendingList = (experiment.candidates || [])
      .filter(c => !c.archived && !historyMap.has(c.id) && (idFilter ? idFilter.has(c.id) : (!latestRound || latestRound.candidateIds.includes(c.id))))
      .slice(0, 24);
    if (!pendingList.length) return { ok: true, experimentId: experiment.id, generatedCount: 0, historyIds: [], note: '没有待生成候选' };

    const historyIds = [];
    const errors = [];
    for (const candidate of pendingList) {
      signal?.throwIfAborted();
      try {
        const built = assembleRollPrompt(experiment.template, candidate);
        const gen = await generateAndSaveHistoryHeadless({
          project,
          readProject,
          ...built,
          sourceChainId: `style-roll:${experiment.id}`,
          sourceChainName: `Roll · ${experiment.name}`,
          modules: [{ id: `roll-candidate:${candidate.id}`, name: 'Roll 候选', content: JSON.stringify({ experimentId: experiment.id, candidateId: candidate.id }), isActive: false, position: 'post' }],
          signal,
        });
        if (gen.historyId) historyIds.push(gen.historyId);
      } catch (error) {
        errors.push({ candidateId: candidate.id, error: error instanceof Error ? error.message : '生图失败' });
        break;
      }
    }
    if (historyIds.length) changed?.('history');
    return { ok: errors.length === 0, experimentId: experiment.id, requestedCount: pendingList.length, generatedCount: historyIds.length, historyIds, ...(errors.length ? { errors } : {}) };
  }

  async saveCandidates({ readProject, experimentId, candidateIds, changed }) {
    const experiment = await this.resolveExperiment(readProject, experimentId);
    const targetIds = Array.isArray(candidateIds) && candidateIds.length ? candidateIds.map(String).slice(0, 8) : [];
    if (!targetIds.length) throw new Error('请指定要保存为风格串的 candidateIds');
    const historyMap = await this.loadCandidateHistoryMap(readProject, experiment.id);
    const saved = [];
    const updatedCandidates = (experiment.candidates || []).map(c => ({ ...c }));

    for (const cid of targetIds) {
      const candidate = updatedCandidates.find(c => c.id === cid);
      if (!candidate) throw new Error(`候选 ${cid} 不存在`);
      const historyItem = historyMap.get(cid);
      if (!historyItem) throw new Error(`候选 ${cid} 尚未出图，无法保存为风格串`);
      const stylePrompt = formatRollCandidateStyle(candidate.tags);
      const chainResp = await readProject('/api/chains', {
        method: 'POST',
        body: {
          name: candidate.tags.slice(0, 3).map(t => t.tag).join(' + ').slice(0, 80) || `Roll 风格串`,
          type: 'style',
          basePrompt: stylePrompt,
          negativePrompt: text(experiment.template?.negativePrompt || ''),
          previewImage: historyItem.imageUrl || '',
          params: experiment.template?.params || {},
          description: `来自 Roll 串「${experiment.name}」`,
        },
      });
      const chainId = text(chainResp?.item?.id || chainResp?.id);
      candidate.savedChainId = chainId;
      saved.push({ candidateId: cid, chainId, stylePrompt });
    }

    await readProject(`/api/style-roll/${encodeURIComponent(experiment.id)}`, {
      method: 'PUT',
      body: { ...experiment, candidates: updatedCandidates, updatedAt: Date.now() },
    });
    changed?.('chains');
    changed?.('style_roll');
    return { ok: true, experimentId: experiment.id, saved };
  }

  startSeries({ keyHash = 'default', project, readProject, searchTags, experimentId, count = 4, maxRounds = 500, stopAtPercent = 5, stopAtPoints = 0, changed }) {
    const current = this.seriesByKey.get(keyHash);
    if (current?.running) throw new Error('连续 Roll 已在进行中，请先停止');
    const controller = new AbortController();
    const state = {
      running: true,
      experimentId: text(experimentId),
      rounds: 0,
      maxRounds: Math.max(1, Math.min(5000, Math.floor(Number(maxRounds) || 500))),
      stopAtPercent: clamp(stopAtPercent, 0, 100, 5),
      stopAtPoints: Math.max(0, Math.floor(Number(stopAtPoints) || 0)),
      stopReason: '',
      lastError: '',
      roundInFlight: false,
      controller,
    };
    this.seriesByKey.set(keyHash, state);

    void (async () => {
      try {
        const exp = await this.resolveExperiment(readProject, state.experimentId);
        state.experimentId = exp.id;
        while (state.running) {
          if (state.rounds >= state.maxRounds) { state.stopReason = 'max_rounds'; break; }
          if (project?.readNaiBalance) {
            try {
              const balance = await project.readNaiBalance();
              const opusPct = Number(balance?.opusFreeRemainingPercent ?? balance?.opusPercent);
              const pts = Number(balance?.totalAnlas ?? balance?.points);
              if (Number.isFinite(opusPct) && state.stopAtPercent > 0 && opusPct <= state.stopAtPercent) { state.stopReason = 'opus_percent'; break; }
              if (Number.isFinite(pts) && state.stopAtPoints > 0 && pts <= state.stopAtPoints) { state.stopReason = 'points'; break; }
            } catch { /* 余额查询暂不可用时不误判停止 */ }
          }
          state.roundInFlight = true;
          const res = await this.runRound({
            project,
            readProject,
            searchTags,
            experimentId: state.experimentId,
            count,
            generate: true,
            changed,
            signal: controller.signal,
          });
          state.roundInFlight = false;
          state.rounds += 1;
          if (!res.ok) {
            state.stopReason = 'generation_error';
            state.lastError = res.errors?.[0]?.error || '生图出错';
            break;
          }
        }
      } catch (error) {
        state.roundInFlight = false;
        if (!state.stopReason) {
          state.stopReason = controller.signal.aborted ? 'user_stop' : /上限/.test(String(error?.message)) ? 'record_full' : 'generation_error';
          state.lastError = error instanceof Error ? error.message : String(error);
        }
      } finally {
        state.running = false;
        state.roundInFlight = false;
      }
    })();

    return {
      ...this.getSeriesState(keyHash),
      headless: true,
      note: '已在后端启动无头连续 Roll，无需停留在 Roll 页面；遇任何失败或达到停止条件将立即停止。',
    };
  }
}

import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import JSZip from 'jszip';
import { normalizeRollArtistKey as rollArtistKey } from '../services/styleRollCore.mjs';
import { selectPurposeEntries } from '../services/promptPurposes.mjs';
import { createDefaultPromptLibraryTree, selectPromptLibraryDirectoryEntries } from '../services/promptLibraryTree.mjs';

const text = value => typeof value === 'string' ? value : value == null ? '' : String(value);
const clamp = (value, min, max, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback;
};
export { HeadlessStyleRollEngine, listArtistFavoritesBackend, setArtistFavoriteBackend } from './agent-style-roll.mjs';
export const normalizeRollArtistKey = tag => rollArtistKey(text(tag));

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
    : ['appearance', 'clothing', 'pose', 'place', 'atmosphere', 'camera'];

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

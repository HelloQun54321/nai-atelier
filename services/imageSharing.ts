import { useEffect, useState } from 'react';
import type { CharacterReferenceAsset, CharacterReferenceSelection, NAIParams, VibeAsset } from '../types';
import { beginImageClipboardCopy, rememberCopiedImage, type ImageGenerationData } from './imageClipboardContext';
import { extractNovelAiMetadataFromPng, extractNovelAiStealthMetadataFromRgba, extractPngMetadata } from './pngMetadata.mjs';
import { parseNovelAIMetadata } from './metadataService';
import { normalizeNoiseSchedule } from './naiNoiseSchedule.mjs';
import { beginExportTarget, saveExportBlob, type ExportReceipt } from './exportLocation';
import { vibeService } from './vibeService';
import { characterReferenceService } from './characterReferenceService';

export const IMAGE_SHARING_STORAGE_KEY = 'nai_clean_shared_images';
export const IMAGE_SHARING_TEXT_STORAGE_KEY = 'nai_shared_image_custom_text';
export const IMAGE_DOWNLOAD_FORMAT_STORAGE_KEY = 'nai_image_download_format';
export type SharedImageCleanContent = 'all' | 'prompts';
/** 图上浮钮的下载按钮：原图，或这份作品的生成信息 JSON。 */
export type ImageDownloadFormat = 'png' | 'json';
export const IMAGE_SHARING_CONTENT_STORAGE_KEY = 'nai_shared_image_clean_content';
const CHANGE_EVENT = 'nai-image-sharing-changed';
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
// 只保留像素、透明度及色彩解释所需块；未知附加块不带入分享副本。
const PIXEL_CHUNKS = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
const COLOR_CHUNKS = new Set(['cHRM', 'gAMA', 'iCCP', 'sRGB', 'cICP', 'sBIT']);
const MAX_PIXELS = 40_000_000;

export const getCleanSharedImages = () => {
  try { return localStorage.getItem(IMAGE_SHARING_STORAGE_KEY) === 'true'; }
  catch { return false; }
};

export const setCleanSharedImages = (enabled: boolean) => {
  localStorage.setItem(IMAGE_SHARING_STORAGE_KEY, String(enabled));
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const getSharedImageCustomText = () => {
  try { return localStorage.getItem(IMAGE_SHARING_TEXT_STORAGE_KEY) ?? ''; }
  catch { return ''; }
};

export const setSharedImageCustomText = (text: string) => {
  localStorage.setItem(IMAGE_SHARING_TEXT_STORAGE_KEY, text);
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const getSharedImageCleanContent = (): SharedImageCleanContent => {
  try { return localStorage.getItem(IMAGE_SHARING_CONTENT_STORAGE_KEY) === 'prompts' ? 'prompts' : 'all'; }
  catch { return 'all'; }
};

export const setSharedImageCleanContent = (value: SharedImageCleanContent) => {
  localStorage.setItem(IMAGE_SHARING_CONTENT_STORAGE_KEY, value);
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const getImageDownloadFormat = (): ImageDownloadFormat => {
  try { return localStorage.getItem(IMAGE_DOWNLOAD_FORMAT_STORAGE_KEY) === 'json' ? 'json' : 'png'; }
  catch { return 'png'; }
};

export const setImageDownloadFormat = (value: ImageDownloadFormat) => {
  localStorage.setItem(IMAGE_DOWNLOAD_FORMAT_STORAGE_KEY, value);
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const useImageDownloadFormat = () => {
  const [format, setFormat] = useState(getImageDownloadFormat);
  useEffect(() => {
    const update = () => setFormat(getImageDownloadFormat());
    window.addEventListener(CHANGE_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(CHANGE_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return format;
};

export const useSharedImageCleanContent = () => {  const [content, setContent] = useState(getSharedImageCleanContent);
  useEffect(() => {
    const update = () => setContent(getSharedImageCleanContent());
    window.addEventListener(CHANGE_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(CHANGE_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return content;
};

export const useSharedImageCustomText = () => {
  const [text, setText] = useState(getSharedImageCustomText);
  useEffect(() => {
    const update = () => setText(getSharedImageCustomText());
    window.addEventListener(CHANGE_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(CHANGE_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return text;
};

export const useCleanSharedImages = () => {
  const [enabled, setEnabled] = useState(getCleanSharedImages);
  useEffect(() => {
    const update = () => setEnabled(getCleanSharedImages());
    window.addEventListener(CHANGE_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(CHANGE_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return enabled;
};

const isPng = (bytes: Uint8Array) => PNG_SIGNATURE.every((value, index) => bytes[index] === value);
const concat = (parts: Uint8Array[]) => {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
};

const readPngChunks = (bytes: Uint8Array) => {
  if (!isPng(bytes)) throw new Error('PNG 图片格式无效');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: { type: string; bytes: Uint8Array }[] = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const end = offset + length + 12;
    if (end > bytes.length) throw new Error('PNG 图片内容不完整');
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (!chunks.length && (type !== 'IHDR' || length !== 13)) throw new Error('PNG 图片头无效');
    chunks.push({ type, bytes: bytes.slice(offset, end) });
    offset = end;
    if (type === 'IEND') return chunks; // 丢弃文件结束块后的任意附带内容。
  }
  throw new Error('PNG 图片缺少结束标记');
};

const ATELIER_META_KEYWORD = 'AtelierMeta';
const ATELIER_REF_IMAGE_CHUNK = 'atRf';
const MAX_ATELIER_META_JSON_BYTES = 3 * 1024 * 1024;
const MAX_ATELIER_REF_IMAGE_BYTES = 1536 * 1024;
const MAX_ATELIER_REF_IMAGES_TOTAL_BYTES = 8 * 1024 * 1024;
const ATELIER_REF_IMAGE_MAX_EDGE = 1472;
const META_CACHE_TTL_MS = 60_000;
const ALLOWED_REF_IMAGE_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg']);

export interface AtelierEmbeddedRefImage {
  key: string;
  mime: string;
  bytes: Uint8Array;
}

export interface AtelierPngVibeSlotMeta {
  vibeId: string;
  vibeName?: string;
  encodingId: string;
  encodingHash?: string;
  model?: string;
  informationExtracted: number;
  informationKnown?: boolean;
  strength: number;
  effectiveStrength?: number;
  encoding?: string;
}

export interface AtelierPngCharacterRefSlotMeta {
  assetId: string;
  assetName?: string;
  sourceHash?: string;
  embedKey?: string;
  type: CharacterReferenceSelection['type'];
  preferSameOutfit?: boolean;
  strength: number;
  fidelity: number;
  informationExtracted?: number;
}

export interface AtelierPngReferenceMeta {
  v: 1;
  model?: string;
  vibes?: {
    enabled: boolean;
    normalizeStrengths: boolean;
    slots: AtelierPngVibeSlotMeta[];
  };
  characterReferences?: {
    enabled: boolean;
    slots: AtelierPngCharacterRefSlotMeta[];
  };
}

const crc32 = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const buildPngChunk = (type: string, data: Uint8Array) => {
  const encoder = new TextEncoder();
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(encoder.encode(type), 4);
  chunk.set(data, 8);
  view.setUint32(chunk.length - 4, crc32(chunk.subarray(4, chunk.length - 4)));
  return chunk;
};

const readPngTextKeyword = (chunk: { type: string; bytes: Uint8Array }): string | null => {
  if (!['tEXt', 'zTXt', 'iTXt'].includes(chunk.type)) return null;
  const payload = chunk.bytes.subarray(8, chunk.bytes.length - 4);
  const nullIndex = payload.indexOf(0);
  if (nullIndex <= 0) return null;
  return new TextDecoder('iso-8859-1').decode(payload.subarray(0, nullIndex));
};

const deflateBytes = async (input: Uint8Array): Promise<Uint8Array | null> => {
  if (typeof CompressionStream !== 'function') return null;
  try {
    const stream = new Blob([Uint8Array.from(input).buffer]).stream().pipeThrough(new CompressionStream('deflate'));
    const reader = stream.getReader();
    const parts: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) parts.push(value);
    }
    return concat(parts);
  } catch {
    return null;
  }
};

export const buildCompressedITxtChunk = async (keyword: string, text: string): Promise<Uint8Array> => {
  if (keyword.includes('\0')) throw new Error('PNG 块关键字无效');
  const encoder = new TextEncoder();
  const keywordBytes = encoder.encode(keyword);
  const rawBytes = encoder.encode(text);
  const compressed = await deflateBytes(rawBytes);
  const isCompressed = Boolean(compressed && compressed.length < rawBytes.length);
  const payloadBytes = isCompressed ? compressed! : rawBytes;
  const header = new Uint8Array([
    ...keywordBytes,
    0,
    isCompressed ? 1 : 0, // compression flag
    0, // compression method: zlib/deflate
    0, // language tag terminator
    0, // translated keyword terminator
  ]);
  return buildPngChunk('iTXt', concat([header, payloadBytes]));
};

export const buildAtelierRefImageChunk = (item: AtelierEmbeddedRefImage): Uint8Array => {
  const encoder = new TextEncoder();
  const mimeBytes = encoder.encode(item.mime);
  const keyBytes = encoder.encode(item.key);
  if (!mimeBytes.length || mimeBytes.length > 255 || !keyBytes.length || keyBytes.length > 65535) {
    throw new Error('内嵌参考图元数据头部无效');
  }
  const header = new Uint8Array(8 + mimeBytes.length + keyBytes.length);
  header[0] = 65; // A
  header[1] = 84; // T
  header[2] = 82; // R
  header[3] = 70; // F
  header[4] = 1;  // version 1
  header[5] = mimeBytes.length;
  header[6] = (keyBytes.length >>> 8) & 0xff;
  header[7] = keyBytes.length & 0xff;
  header.set(mimeBytes, 8);
  header.set(keyBytes, 8 + mimeBytes.length);
  return buildPngChunk(ATELIER_REF_IMAGE_CHUNK, concat([header, item.bytes]));
};

export const embedAtelierMetaIntoPng = async (
  source: Uint8Array,
  meta: AtelierPngReferenceMeta,
  refImages: AtelierEmbeddedRefImage[] = [],
): Promise<Uint8Array> => {
  const chunks = readPngChunks(source);
  const kept = chunks.filter(
    chunk => chunk.type !== 'IEND'
      && chunk.type !== ATELIER_REF_IMAGE_CHUNK
      && readPngTextKeyword(chunk) !== ATELIER_META_KEYWORD,
  );
  const iend = chunks[chunks.length - 1];
  const metaChunk = await buildCompressedITxtChunk(ATELIER_META_KEYWORD, JSON.stringify(meta));
  const refChunks: Uint8Array[] = [];
  const seenKeys = new Set<string>();
  let totalRefBytes = 0;
  for (const item of refImages) {
    if (!item?.key || seenKeys.has(item.key) || !ALLOWED_REF_IMAGE_MIMES.has(item.mime)) continue;
    if (!item.bytes.length || item.bytes.length > MAX_ATELIER_REF_IMAGE_BYTES) continue;
    if (refChunks.length >= 16 || totalRefBytes + item.bytes.length > MAX_ATELIER_REF_IMAGES_TOTAL_BYTES) break;
    seenKeys.add(item.key);
    totalRefBytes += item.bytes.length;
    refChunks.push(buildAtelierRefImageChunk(item));
  }
  return concat([source.slice(0, 8), ...kept.map(chunk => chunk.bytes), metaChunk, ...refChunks, iend.bytes]);
};

const vibeAssetCache = new Map<string, { value: VibeAsset; expiresAt: number }>();
const vibeEncodingCache = new Map<string, { value: { encoding: string; encodingHash?: string; model?: string }; expiresAt: number }>();
const charRefCache = new Map<string, { value: CharacterReferenceAsset; expiresAt: number }>();
const charRefImageCache = new Map<string, { value: { mime: string; bytes: Uint8Array }; expiresAt: number }>();

const canvasToEncodedBlob = (canvas: HTMLCanvasElement, mime: string, quality: number) =>
  new Promise<Blob | null>(resolve => canvas.toBlob(blob => resolve(blob), mime, quality));

/** 将精准参考图压缩为贴合 NAI 上限分辨率的高质 WebP（不支持时回退 JPEG 或合格原图）。 */
export const compressReferenceImageForPng = async (blob: Blob): Promise<{ mime: string; bytes: Uint8Array } | null> => {
  const rawBytes = new Uint8Array(await blob.arrayBuffer());
  const rawMime = ALLOWED_REF_IMAGE_MIMES.has(blob.type) ? blob.type : '';
  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    try {
      const bitmap = await createImageBitmap(blob);
      try {
        const longest = Math.max(bitmap.width, bitmap.height);
        const scale = longest > ATELIER_REF_IMAGE_MAX_EDGE ? ATELIER_REF_IMAGE_MAX_EDGE / longest : 1;
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, width, height);
          let encoded = await canvasToEncodedBlob(canvas, 'image/webp', 0.88);
          if (!encoded || encoded.type !== 'image/webp') {
            encoded = await canvasToEncodedBlob(canvas, 'image/jpeg', 0.90);
          }
          if (encoded && ALLOWED_REF_IMAGE_MIMES.has(encoded.type)) {
            const encodedBytes = new Uint8Array(await encoded.arrayBuffer());
            if (encodedBytes.length > 0 && encodedBytes.length <= MAX_ATELIER_REF_IMAGE_BYTES) {
              // 若原图已足够小且未超尺寸上限，优先保留体积更小者
              if (scale === 1 && rawMime && rawBytes.length > 0 && rawBytes.length <= encodedBytes.length) {
                return { mime: rawMime, bytes: rawBytes };
              }
              return { mime: encoded.type, bytes: encodedBytes };
            }
          }
        }
      } finally {
        bitmap.close();
      }
    } catch {
      // 解码失败时回退到原图合格检查
    }
  }
  if (rawMime && rawBytes.length > 0 && rawBytes.length <= MAX_ATELIER_REF_IMAGE_BYTES) {
    return { mime: rawMime, bytes: rawBytes };
  }
  return null;
};

const readTimedCache = <T,>(cache: Map<string, { value: T; expiresAt: number }>, key: string): T | null => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) { cache.delete(key); return null; }
  return entry.value;
};

const writeTimedCache = <T,>(cache: Map<string, { value: T; expiresAt: number }>, key: string, value: T) => {
  if (cache.size >= 200) cache.clear();
  cache.set(key, { value, expiresAt: Date.now() + META_CACHE_TTL_MS });
};

export const buildAtelierReferenceBundle = async (
  params?: Partial<NAIParams> | null,
): Promise<{ meta: AtelierPngReferenceMeta; refImages: AtelierEmbeddedRefImage[] } | null> => {
  if (!params) return null;
  const activeVibes = params.vibes?.enabled && params.vibes.slots.length > 0 ? params.vibes : null;
  const activeRefs = params.characterReferences?.enabled && params.characterReferences.slots.length > 0 ? params.characterReferences : null;
  if (!activeVibes && !activeRefs) return null;

  const meta: AtelierPngReferenceMeta = {
    v: 1,
    ...(typeof params.model === 'string' && params.model ? { model: params.model } : {}),
  };
  const refImages: AtelierEmbeddedRefImage[] = [];

  if (activeVibes) {
    const slots = await Promise.all(activeVibes.slots.map(async (slot): Promise<AtelierPngVibeSlotMeta> => {
      let asset = readTimedCache(vibeAssetCache, slot.vibeId);
      if (!asset && slot.vibeId) {
        try {
          asset = await vibeService.get(slot.vibeId);
          if (asset) writeTimedCache(vibeAssetCache, slot.vibeId, asset);
        } catch {
          // 资产已被删除或离线时仍保留槽位索引
        }
      }
      const encKey = `${slot.vibeId}:${slot.encodingId}`;
      let encData = readTimedCache(vibeEncodingCache, encKey);
      if (!encData && slot.vibeId && slot.encodingId) {
        try {
          const fetched = await vibeService.getEncodingData(slot.vibeId, slot.encodingId);
          if (fetched?.encoding) {
            encData = {
              encoding: fetched.encoding,
              encodingHash: fetched.variant?.encodingHash,
              model: fetched.variant?.model,
            };
            writeTimedCache(vibeEncodingCache, encKey, encData);
          }
        } catch {
          // 编码读取失败时静默降级为仅索引
        }
      }
      const variant = asset?.encodings?.find(item => item.id === slot.encodingId);
      const encodingHash = encData?.encodingHash || variant?.encodingHash;
      const slotModel = encData?.model || variant?.model;
      return {
        vibeId: slot.vibeId,
        ...(slot.vibeName || asset?.name ? { vibeName: slot.vibeName || asset?.name } : {}),
        encodingId: slot.encodingId,
        ...(encodingHash ? { encodingHash } : {}),
        ...(slotModel ? { model: slotModel } : {}),
        informationExtracted: slot.informationExtracted,
        ...(slot.informationKnown !== undefined ? { informationKnown: slot.informationKnown } : {}),
        strength: slot.strength,
        ...(slot.effectiveStrength !== undefined ? { effectiveStrength: slot.effectiveStrength } : {}),
        ...(encData?.encoding ? { encoding: encData.encoding } : {}),
      };
    }));
    meta.vibes = {
      enabled: true,
      normalizeStrengths: Boolean(activeVibes.normalizeStrengths),
      slots,
    };
  }

  if (activeRefs) {
    const refImagesByKey = new Map<string, AtelierEmbeddedRefImage>();
    let totalRefBytes = 0;
    const slots = await Promise.all(activeRefs.slots.map(async (slot): Promise<AtelierPngCharacterRefSlotMeta> => {
      let asset = readTimedCache(charRefCache, slot.assetId);
      if (!asset && slot.assetId) {
        try {
          asset = await characterReferenceService.get(slot.assetId);
          if (asset) writeTimedCache(charRefCache, slot.assetId, asset);
        } catch {
          // 原素材已删除时仍保留索引信息
        }
      }
      const embedKey = asset?.sourceHash || slot.assetId;
      let hasEmbeddedImage = embedKey ? refImagesByKey.has(embedKey) : false;
      if (embedKey && !hasEmbeddedImage && refImagesByKey.size < 16) {
        let compressed = readTimedCache(charRefImageCache, slot.assetId);
        if (!compressed) {
          const imageUrl = asset?.originalImageUrl || (slot.assetId ? `/api/character-references/${encodeURIComponent(slot.assetId)}/image` : '');
          if (imageUrl) {
            try {
              const resp = await fetch(imageUrl);
              if (resp.ok) {
                const compressedResult = await compressReferenceImageForPng(await resp.blob());
                if (compressedResult) {
                  compressed = compressedResult;
                  writeTimedCache(charRefImageCache, slot.assetId, compressedResult);
                }
              }
            } catch {
              // 离线或拉取失败时静默降级为仅索引哈希
            }
          }
        }
        if (compressed && totalRefBytes + compressed.bytes.length <= MAX_ATELIER_REF_IMAGES_TOTAL_BYTES) {
          if (!refImagesByKey.has(embedKey)) {
            refImagesByKey.set(embedKey, { key: embedKey, mime: compressed.mime, bytes: compressed.bytes });
            totalRefBytes += compressed.bytes.length;
          }
          hasEmbeddedImage = true;
        }
      }
      return {
        assetId: slot.assetId,
        ...(slot.assetName || asset?.name ? { assetName: slot.assetName || asset?.name } : {}),
        ...(asset?.sourceHash ? { sourceHash: asset.sourceHash } : {}),
        ...(hasEmbeddedImage && embedKey ? { embedKey } : {}),
        type: slot.type,
        ...(slot.preferSameOutfit !== undefined ? { preferSameOutfit: slot.preferSameOutfit } : {}),
        strength: slot.strength,
        fidelity: slot.fidelity,
        ...(slot.informationExtracted !== undefined ? { informationExtracted: slot.informationExtracted } : {}),
      };
    }));
    refImages.push(...refImagesByKey.values());
    meta.characterReferences = {
      enabled: true,
      slots,
    };
  }

  // 防膨胀：超过 3 MiB 时剥离完整 Vibe 向量，降级为纯哈希与 ID 索引
  if (meta.vibes && new TextEncoder().encode(JSON.stringify(meta)).length > MAX_ATELIER_META_JSON_BYTES) {
    meta.vibes = {
      ...meta.vibes,
      slots: meta.vibes.slots.map(({ encoding: _dropped, ...rest }) => rest),
    };
  }
  return { meta, refImages };
};

export const buildAtelierReferenceMeta = async (params?: Partial<NAIParams> | null): Promise<AtelierPngReferenceMeta | null> => {
  const bundle = await buildAtelierReferenceBundle(params);
  return bundle?.meta ?? null;
};

const applyReferenceMetaToBlob = async (blob: Blob, params?: Partial<NAIParams> | null): Promise<Blob> => {
  if (!params) return blob;
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (!isPng(bytes)) return blob;
    const bundle = await buildAtelierReferenceBundle(params);
    if (!bundle) return blob;
    const updated = await embedAtelierMetaIntoPng(bytes, bundle.meta, bundle.refImages);
    return new Blob([updated.slice().buffer], { type: 'image/png' });
  } catch {
    return blob;
  }
};

const sharingTextChunks = (text: string, parameters: Record<string, unknown>) => {
  if (text.includes('\0')) throw new Error('自定义图片文本不能包含空字符');
  const entries: string[][] = [];
  if (text.trim()) { entries.push(['Description', text]); parameters.prompt = text; }
  if (Object.keys(parameters).length) entries.push(['Comment', JSON.stringify(parameters)]);
  const encoder = new TextEncoder();
  return entries.map(([keyword, value]) => buildPngChunk('iTXt', concat([encoder.encode(keyword), new Uint8Array(5), encoder.encode(value)])));
};

// 只重建已知参数，不携带未知文本、提示词、参考原料或原签名；缺失项不补默认值。
const sharingParameters = (rawSources: (string | null)[]) => {
  const sources: Record<string, unknown>[] = [];
  for (const raw of rawSources) {
    try {
      const value = JSON.parse(raw ?? 'null');
      if (value && typeof value === 'object' && !Array.isArray(value)) sources.push(value);
    } catch {
      if (!raw?.includes('Steps:')) continue;
      const value: Record<string, unknown> = {};
      const parameters = raw.slice(raw.indexOf('Steps:'));
      for (const [label, key] of [['Steps', 'steps'], ['CFG scale', 'scale'], ['Seed', 'seed']]) {
        const match = parameters.match(new RegExp(`${label}:\\s*([^,]+)`));
        if (match && match[1].trim() && Number.isFinite(Number(match[1]))) value[key] = Number(match[1]);
      }
      const sampler = parameters.match(/Sampler:\s*([^,]+)/)?.[1].trim();
      if (sampler) {
        // 仅提示词清洗保留原文采样器；有括号日程时拆出 noise_schedule，避免粘进采样器名。
        const scheduled = sampler.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
        if (scheduled) {
          value.sampler = scheduled[1].trim();
          value.noise_schedule = normalizeNoiseSchedule(scheduled[2]);
        } else {
          value.sampler = sampler;
        }
      }
      const size = parameters.match(/Size:\s*(\d+)x(\d+)/);
      if (size) { value.width = Number(size[1]); value.height = Number(size[2]); }
      sources.push(value);
    }
  }
  const pick = (records: Record<string, unknown>[], keys: string[], valid: (value: unknown) => boolean) => {
    const result: Record<string, unknown> = {};
    for (const key of keys) {
      const record = records.find(source => Object.hasOwn(source, key) && valid(source[key]));
      if (record) result[key] = record[key];
    }
    return result;
  };
  const numeric = (value: unknown) => value === null || (typeof value === 'number' && Number.isFinite(value));
  const flag = (value: unknown) => value === null || typeof value === 'boolean';
  const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const result = pick(sources, ['width', 'height', 'steps', 'seed', 'scale', 'cfg_rescale', 'cfgRescale', 'uncond_scale', 'n_samples', 'params_version', 'strength', 'noise', 'extra_noise_seed', 'skip_cfg_above_sigma', 'skip_cfg_below_sigma', 'dynamic_thresholding_percentile', 'dynamic_thresholding_mimic_scale', 'controlnet_strength', 'inpaint_width', 'inpaint_height', 'inpaint_strength', 'inpaint_noise', 'inpaintImg2ImgStrength', 'transparentWeight', 'ucPreset'], numeric);
  Object.assign(result, pick(sources, ['sm', 'sm_dyn', 'dynamic_thresholding', 'hide_debug_overlay', 'legacy', 'legacy_v3_extend', 'add_original_image', 'deliberate_euler_ancestral_bug', 'prefer_brownian', 'tag_hint_transparent_background', 'transparent', 'straight_alpha', 'use_coords', 'useCoords', 'use_order', 'variety', 'qualityToggle', 'normalize_reference_strength_multiple', 'image_normalize', 'color_correct'], flag));
  Object.assign(result, pick(sources, ['sampler', 'noise_schedule', 'Source', 'source', 'model', 'model_name', 'model_hash', 'model_version', 'alphaMode', 'qualityPresetId', 'ucPresetId', 'controlnet_model', 'request_type'], value => value === null || typeof value === 'string'));
  Object.assign(result, pick(sources, ['lora_unet_weights', 'lora_clip_weights'], value => value === null));
  Object.assign(result, pick(sources, ['reference_information_extracted_multiple', 'reference_strength_multiple', 'reference_fidelity_multiple'], value => Array.isArray(value) && value.every(numeric)));
  for (const key of ['v4_prompt', 'v4_negative_prompt', 'v5_prompt', 'v5_negative_prompt']) {
    const prompts = sources.map(source => source[key]).filter(object);
    const structured = pick(prompts, ['use_coords', 'use_order', 'legacy_uc'], flag);
    const captions = prompts.map(prompt => prompt.caption).filter(object);
    const characters = captions.map(caption => caption.char_captions).filter(Array.isArray);
    if (characters.length) {
      const slots = Array.from({ length: Math.max(...characters.map(list => list.length)) }, (_, index) => {
        const values = characters.map(list => list[index]).filter(object);
        const centers = values.map(value => value.centers).find(Array.isArray);
        return centers ? { centers: centers.filter(object).map(center => pick([center], ['x', 'y'], numeric)) } : {};
      });
      structured.caption = { char_captions: slots };
    }
    if (Object.keys(structured).length) result[key] = structured;
  }
  const characters = sources.map(source => source.characters).find(Array.isArray);
  if (characters) result.characters = characters.filter(object).map(character => ({ ...pick([character], ['x', 'y'], numeric), ...pick([character], ['enabled'], flag) }));
  const imageToImage = sources.map(source => source.img2img).filter(object);
  const edit = { ...pick(imageToImage, ['strength', 'noise'], numeric), ...pick(imageToImage, ['color_correct'], flag) };
  if (Object.keys(edit).length) result.img2img = edit;
  return result;
};

/** 创建独立 PNG 分享副本；自定义文本只从用户输入新建，不继承原信息。 */
export const cleanPngForSharing = async (source: Uint8Array, customText = '', content: SharedImageCleanContent = 'all'): Promise<Uint8Array> => {
  const chunks = readPngChunks(source);
  const header = new DataView(chunks[0].bytes.buffer);
  const width = header.getUint32(8);
  const height = header.getUint32(12);
  if (!width || !height || width * height > MAX_PIXELS) throw new Error('图片过大，无法安全创建分享副本');
  if (chunks.some(chunk => ['acTL', 'fcTL', 'fdAT'].includes(chunk.type))) throw new Error('暂不支持清洗动画 PNG，请下载原图');
  const signature = source.slice(0, 8);
  const kept = chunks.filter(chunk => PIXEL_CHUNKS.has(chunk.type) || COLOR_CHUNKS.has(chunk.type));
  const stripped = concat([signature, ...kept.map(chunk => chunk.bytes)]);
  const { decode, encode, convertIndexedToRgb } = await import('fast-png');
  const decoded = decode(stripped, { checkCrc: true });
  const png = decoded.palette?.[0]?.length === 4
    ? { ...decoded, data: convertIndexedToRgb(decoded), channels: 4, depth: 8 as const }
    : decoded;
  let parameters: Record<string, unknown> = {};
  if (content === 'prompts') {
    let hidden: string | null = null;
    if ((png.channels === 4 || png.channels === 2) && (png.depth === 8 || png.depth === 16)) {
      const rgba = png.channels === 4 && png.depth === 8 ? png.data as Uint8Array : new Uint8Array(width * height * 4);
      if (rgba !== png.data) {
        for (let index = 0; index < width * height; index++) rgba[index * 4 + 3] = png.data[index * png.channels + png.channels - 1] >>> (png.depth === 16 ? 8 : 0);
      }
      hidden = await extractNovelAiStealthMetadataFromRgba(rgba, width, height);
    }
    parameters = sharingParameters([await extractNovelAiMetadataFromPng(source.slice().buffer), hidden]);
  }
  const textChunks = sharingTextChunks(customText, parameters);
  const appendText = (cleaned: Uint8Array) => textChunks.length
    ? concat([cleaned.slice(0, -12), ...textChunks, cleaned.slice(-12)]) : cleaned;
  // NovelAI 隐藏参数按 x 优先顺序编码在 Alpha 最低位。也识别未压缩的 stealth_pnginfo。
  // 普通透明图片不改 Alpha；仅确认隐藏头后抹掉该通道载荷，保留 RGB 和透明背景。
  const magicLength = 'stealth_pngcomp'.length;
  if ((png.channels === 4 || png.channels === 2) && (png.depth === 8 || png.depth === 16) && width * height >= magicLength * 8) {
    const alpha = png.channels - 1;
    const shift = png.depth === 16 ? 8 : 0;
    let magic = '';
    for (let byte = 0; byte < magicLength; byte++) {
      let value = 0;
      for (let bit = 0; bit < 8; bit++) {
        const index = byte * 8 + bit;
        const x = Math.floor(index / height);
        const y = index % height;
        value = (value << 1) | ((png.data[(y * width + x) * png.channels + alpha] >>> shift) & 1);
      }
      magic += String.fromCharCode(value);
    }
    if (magic === 'stealth_pngcomp' || magic === 'stealth_pnginfo') {
      const data = png.data.slice();
      const max = png.depth === 16 ? 65535 : 255;
      const mask = 1 << shift;
      for (let index = alpha; index < data.length; index += png.channels) {
        // 将近乎不透明像素统一恢复为全不透明；其余透明度最多变化一个 8 位刻度。
        data[index] = data[index] >= max - mask ? max : data[index] & ~mask;
      }
      const encoded = readPngChunks(encode({ width, height, data, depth: png.depth, channels: png.channels }));
      return appendText(concat([signature, encoded[0].bytes, ...kept.filter(chunk => COLOR_CHUNKS.has(chunk.type) && !(decoded.palette && chunk.type === 'sBIT')).map(chunk => chunk.bytes), ...encoded.slice(1).map(chunk => chunk.bytes)]));
    }
  }
  return appendText(stripped);
};

const readImage = async (source: string) => {
  const response = await fetch(source);
  if (!response.ok) throw new Error(`读取图片失败 (${response.status})`);
  return response.blob();
};

/** 非 PNG 图片复制／清洗时转为 PNG，浏览器负责应用原始方向与色彩配置。 */
const convertToPng = async (blob: Blob): Promise<Blob> => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (isPng(bytes)) return blob;
  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELS) throw new Error('图片过大，无法创建分享副本');
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法处理图片');
    context.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      result => result ? resolve(result) : reject(new Error('图片转换失败')), 'image/png',
    ));
  } finally { bitmap.close(); }
};

export const prepareImageBlob = async (original: Blob, clean: boolean, pngRequired: boolean, customText: string, content: SharedImageCleanContent) => {
  if (!clean && !pngRequired) return original;
  const png = await convertToPng(original);
  if (!clean) return png.type === 'image/png' ? png : new Blob([await png.arrayBuffer()], { type: 'image/png' });
  const cleaned = await cleanPngForSharing(new Uint8Array(await png.arrayBuffer()), customText, content);
  return new Blob([cleaned.slice().buffer], { type: 'image/png' });
};

const prepareImage = async (source: string, clean: boolean, pngRequired: boolean, customText: string, content: SharedImageCleanContent) => prepareImageBlob(await readImage(source), clean, pngRequired, customText, content);

export const imageSharingFilename = (filename: string, blob: Blob, clean: boolean) => {
  const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
  const name = filename.replace(/\.[^.]+$/, '') || 'NAI';
  return `${name}${clean ? '-分享版' : ''}.${extension}`;
};

/** 有可复现的生成数据才值得导出 JSON；只有图片的条目仍下载原图。 */
export const hasImageGenerationData = (data?: ImageGenerationData) => Boolean(data && (data.prompt?.trim() || data.negativePrompt?.trim() || data.params));

export const imageGenerationBlob = (filename: string, data?: ImageGenerationData, raw?: string) => new Blob([JSON.stringify({
  image: filename,
  prompt: data?.prompt ?? '',
  negativePrompt: data?.negativePrompt ?? '',
  params: data?.params ?? {},
  ...(raw ? { metadata: raw } : {}),
}, null, 2)], { type: 'application/json' });

/**
 * NovelAI 把生成信息写在 PNG 的 iTXt（Comment／Description）或 Alpha 最低位里。
 * 打开「下载生成信息」时优先读图上自带的这份，线上图库／收藏图没有页面快照也能导出。
 */
export const readGenerationFromPng = async (blob: Blob): Promise<{ data: ImageGenerationData; raw: string } | null> => {
  if (blob.type !== 'image/png') return null;
  try {
    const raw = await extractPngMetadata(new Uint8Array(await blob.arrayBuffer()));
    if (!raw) return null;
    const parsed = parseNovelAIMetadata(raw);
    return { data: { prompt: parsed.prompt, negativePrompt: parsed.negativePrompt, params: parsed.params }, raw };
  } catch {
    return null;
  }
};

export const predictSharedImageFilename = (
  filename: string,
  clean = getCleanSharedImages(),
  format: ImageDownloadFormat = getImageDownloadFormat(),
) => {
  const name = filename.replace(/\.[^.]+$/, '') || 'NAI';
  if (format === 'json') return `${name}.json`;
  const extMatch = filename.match(/\.([^.]+)$/);
  const ext = clean ? 'png' : (extMatch ? extMatch[1].toLowerCase() : 'png');
  return `${name}${clean ? '-分享版' : ''}.${ext}`;
};

export const prepareSharedImageDownload = async (
  source: string,
  filename: string,
  clean = getCleanSharedImages(),
  data?: ImageGenerationData,
  format: ImageDownloadFormat = getImageDownloadFormat(),
): Promise<{ blob: Blob; filename: string; isJson: boolean }> => {
  if (format === 'json') {
    // 选了 JSON 就只导生成信息：优先读 PNG 元数据并补齐 D1 中的参考配置。
    const blob = await readImage(source);
    const fromPng = await readGenerationFromPng(blob);
    const payload: ImageGenerationData | undefined = fromPng?.data
      ? {
          ...fromPng.data,
          params: {
            ...fromPng.data.params,
            ...(!fromPng.data.params?.vibes && data?.params?.vibes ? { vibes: data.params.vibes } : {}),
            ...(!fromPng.data.params?.characterReferences && data?.params?.characterReferences ? { characterReferences: data.params.characterReferences } : {}),
          },
        }
      : (hasImageGenerationData(data) ? data : undefined);
    const name = filename.replace(/\.[^.]+$/, '') || 'NAI';
    return {
      blob: imageGenerationBlob(filename, payload, fromPng?.raw),
      filename: `${name}.json`,
      isJson: true,
    };
  }
  const rawBlob = await prepareImage(source, clean, false, getSharedImageCustomText(), getSharedImageCleanContent());
  const blob = !clean && data?.params ? await applyReferenceMetaToBlob(rawBlob, data.params) : rawBlob;
  return {
    blob,
    filename: imageSharingFilename(filename, blob, clean),
    isJson: false,
  };
};

export const downloadSharedImage = async (source: string, filename: string, clean = getCleanSharedImages(), data?: ImageGenerationData): Promise<ExportReceipt> => {
  const target = beginExportTarget();
  const prepared = await prepareSharedImageDownload(source, filename, clean, data);
  return saveExportBlob(prepared.blob, prepared.filename, target);
};

export const copySharedImage = async (source: string, clean = getCleanSharedImages(), data?: ImageGenerationData) => {
  if (window.isSecureContext === false || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('当前浏览器无法复制图片，请使用电脑 localhost／HTTPS 打开，或下载后发送');
  }
  // 同步提交 ClipboardItem，异步读取图片留在 Promise 内，保留 Safari 的点击授权。
  const copyRevision = beginImageClipboardCopy();
  const customText = getSharedImageCustomText();
  const content = getSharedImageCleanContent();
  const original = readImage(source);
  const png = original.then(async blob => {
    const prepared = await prepareImageBlob(blob, clean, true, customText, content);
    return !clean && data?.params ? applyReferenceMetaToBlob(prepared, data.params) : prepared;
  });
  void png.catch(() => {}); // 浏览器拒绝剪贴板时仍接住尚未完成的图片读取错误。
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    await rememberCopiedImage(copyRevision, await png, await original, data);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotAllowedError') throw new Error('浏览器未允许复制图片，请允许剪贴板访问后重试，或下载后发送');
    throw error;
  }
};

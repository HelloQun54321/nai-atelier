import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encode } from 'fast-png';
import {
  buildAtelierReferenceMeta,
  cleanPngForSharing,
  embedAtelierMetaIntoPng,
  prepareSharedImageDownload,
  type AtelierPngReferenceMeta,
} from '../../services/imageSharing';
import { extractImageMetadata } from '../../services/pngMetadata.mjs';
import { extractRawMetadataFromJsonText, parseNovelAIMetadata } from '../../services/metadataService';
import { vibeService } from '../../services/vibeService';
import { characterReferenceService } from '../../services/characterReferenceService';

const makeSamplePng = () => encode({
  width: 32,
  height: 32,
  channels: 4,
  data: new Uint8Array(32 * 32 * 4).fill(255),
});

const crc32 = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const addITxtChunk = (pngBytes: Uint8Array, keyword: string, text: string) => {
  const encoder = new TextEncoder();
  const payload = new Uint8Array([
    ...encoder.encode(keyword), 0, 0, 0, 0, 0,
    ...encoder.encode(text),
  ]);
  const chunk = new Uint8Array(payload.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, payload.length);
  chunk.set(encoder.encode('iTXt'), 4);
  chunk.set(payload, 8);
  view.setUint32(chunk.length - 4, crc32(chunk.subarray(4, chunk.length - 4)));
  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.slice(0, -12), 0);
  out.set(chunk, pngBytes.length - 12);
  out.set(pngBytes.slice(-12), pngBytes.length - 12 + chunk.length);
  return out;
};

const encodeStealthAlphaInfo = (width: number, height: number, jsonObj: unknown) => {
  const rgba = new Uint8Array(width * height * 4).fill(254);
  const magic = new TextEncoder().encode('stealth_pnginfo');
  const payload = new TextEncoder().encode(JSON.stringify(jsonObj));
  const len = payload.length * 8;
  const header = new Uint8Array([...magic, (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255]);
  const full = new Uint8Array(header.length + payload.length);
  full.set(header, 0);
  full.set(payload, header.length);
  for (let byteIdx = 0; byteIdx < full.length; byteIdx++) {
    for (let bit = 0; bit < 8; bit++) {
      const bitIndex = byteIdx * 8 + bit;
      const x = Math.floor(bitIndex / height);
      const y = bitIndex % height;
      const bitVal = (full[byteIdx] >>> (7 - bit)) & 1;
      rgba[(y * width + x) * 4 + 3] = (rgba[(y * width + x) * 4 + 3] & 0xfe) | bitVal;
    }
  }
  return encode({ width, height, channels: 4, data: rgba });
};

describe('PNG AtelierMeta 参考元数据往返、降级与清洗', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('带 NAI Comment 与 AtelierMeta 的 PNG 可往返提取氛围参考向量与精准参考索引', async () => {
    const base = addITxtChunk(
      makeSamplePng(),
      'Comment',
      JSON.stringify({ prompt: '1girl, solo', uc: 'lowres', steps: 28, scale: 5, sampler: 'k_euler_ancestral', Source: 'NovelAI Diffusion V4.5 4BDE2A90' }),
    );
    const meta: AtelierPngReferenceMeta = {
      v: 1,
      model: 'nai-diffusion-4-5-full',
      vibes: {
        enabled: true,
        normalizeStrengths: true,
        slots: [{
          vibeId: 'vibe-1',
          vibeName: 'Watercolor',
          encodingId: 'enc-1',
          encodingHash: 'hash-v1',
          model: 'nai-diffusion-4-5-full',
          informationExtracted: 0.85,
          strength: 0.6,
          encoding: 'BASE64_VIBE_VECTOR',
        }],
      },
      characterReferences: {
        enabled: true,
        slots: [{
          assetId: 'ref-1',
          assetName: 'Heroine',
          sourceHash: 'sha256-heroine',
          type: 'character_style',
          strength: 1,
          fidelity: 0.9,
          preferSameOutfit: true,
        }],
      },
    };
    const embeddedPng = await embedAtelierMetaIntoPng(base, meta);
    const extracted = await extractImageMetadata(embeddedPng);
    expect(extracted).toBeTruthy();

    const parsed = parseNovelAIMetadata(extracted!);
    expect(parsed.prompt).toBe('1girl, solo');
    expect(parsed.params.vibes?.embedded).toEqual({
      model: 'nai-diffusion-4-5-full',
      encodings: ['BASE64_VIBE_VECTOR'],
      strengths: [0.6],
      information: [0.85],
    });
    expect(parsed.importedAtelierMeta?.vibes?.slots[0]).toMatchObject({
      vibeId: 'vibe-1',
      encodingId: 'enc-1',
      encodingHash: 'hash-v1',
    });
    expect(parsed.importedAtelierMeta?.characterReferences).toEqual({
      enabled: true,
      slots: [{
        assetId: 'ref-1',
        assetName: 'Heroine',
        sourceHash: 'sha256-heroine',
        type: 'character_style',
        strength: 1,
        fidelity: 0.9,
        preferSameOutfit: true,
      }],
    });
  });

  it('纯 Stealth 隐写 PNG 附加 AtelierMeta 时两者同时保留，不跳过像素读取', async () => {
    const stealthPng = encodeStealthAlphaInfo(48, 48, {
      prompt: 'stealth prompt',
      uc: 'stealth neg',
      steps: 24,
      scale: 5,
      sampler: 'k_euler',
    });
    const meta: AtelierPngReferenceMeta = {
      v: 1,
      model: 'nai-diffusion-5-full',
      characterReferences: {
        enabled: true,
        slots: [{ assetId: 'ref-s', sourceHash: 'hash-s', type: 'character', strength: 1, fidelity: 1 }],
      },
    };
    const combined = await embedAtelierMetaIntoPng(stealthPng, meta);
    const extracted = await extractImageMetadata(combined);
    const parsed = parseNovelAIMetadata(extracted!);
    expect(parsed.prompt).toBe('stealth prompt');
    expect(parsed.negativePrompt).toBe('stealth neg');
    expect(parsed.importedAtelierMeta?.characterReferences?.slots[0].sourceHash).toBe('hash-s');
  });

  it('超过 3 MiB 时 buildAtelierReferenceMeta 自动降级剥离 Vibe 编码向量只留索引', async () => {
    const hugeEncoding = 'A'.repeat(3_200_000);
    vi.spyOn(vibeService, 'get').mockResolvedValue({
      id: 'v-huge',
      name: 'Huge',
      sourceHash: 'src',
      hasOriginal: true,
      defaultStrength: 0.6,
      encodings: [{ id: 'e-huge', model: 'nai-diffusion-5-full', modelKey: 'v5full', informationExtracted: 1, encodingHash: 'h-huge', createdAt: 1 }],
      archived: false,
      createdAt: 1,
      updatedAt: 1,
    });
    vi.spyOn(vibeService, 'getEncodingData').mockResolvedValue({
      encoding: hugeEncoding,
      variant: { id: 'e-huge', model: 'nai-diffusion-5-full', modelKey: 'v5full', informationExtracted: 1, encodingHash: 'h-huge', createdAt: 1 },
    });
    vi.spyOn(characterReferenceService, 'get').mockResolvedValue({
      id: 'c1',
      name: 'Char1',
      sourceHash: 'c1-hash',
      originalImageUrl: '/a',
      thumbnailUrl: '/t',
      defaultStrength: 1,
      defaultFidelity: 1,
      archived: false,
      createdAt: 1,
      updatedAt: 1,
    });

    const meta = await buildAtelierReferenceMeta({
      model: 'nai-diffusion-5-full',
      vibes: {
        enabled: true,
        normalizeStrengths: false,
        slots: [{ vibeId: 'v-huge', encodingId: 'e-huge', informationExtracted: 1, strength: 0.7 }],
      },
      characterReferences: {
        enabled: true,
        slots: [{ assetId: 'c1', type: 'character_style', strength: 1, fidelity: 1 }],
      },
    });
    expect(meta?.vibes?.slots[0].encoding).toBeUndefined();
    expect(meta?.vibes?.slots[0].encodingHash).toBe('h-huge');
    expect(meta?.characterReferences?.slots[0].sourceHash).toBe('c1-hash');
  });

  it('cleanPngForSharing 在 all 与 prompts 两种清洗模式下均彻底清除 AtelierMeta', async () => {
    const base = addITxtChunk(
      makeSamplePng(),
      'Comment',
      JSON.stringify({ prompt: 'clean me', uc: 'bad', steps: 20 }),
    );
    const withMeta = await embedAtelierMetaIntoPng(base, {
      v: 1,
      model: 'nai-diffusion-5-full',
      vibes: {
        enabled: true,
        normalizeStrengths: true,
        slots: [{ vibeId: 'v1', encodingId: 'e1', encodingHash: 'eh1', informationExtracted: 1, strength: 0.6, encoding: 'SECRET_VIBE' }],
      },
    });
    for (const mode of ['all', 'prompts'] as const) {
      const cleaned = await cleanPngForSharing(withMeta, '', mode);
      const raw = await extractImageMetadata(cleaned);
      if (raw) {
        const parsed = parseNovelAIMetadata(raw);
        expect(parsed.importedAtelierMeta).toBeUndefined();
        expect(parsed.params.vibes).toBeUndefined();
      }
      expect(new TextDecoder('latin1').decode(cleaned)).not.toContain('AtelierMeta');
      expect(new TextDecoder('latin1').decode(cleaned)).not.toContain('SECRET_VIBE');
    }
  });

  it('JSON 导出模式保留传入 D1 的 vibes 与 characterReferences，并可重新导入', async () => {
    const base = addITxtChunk(makeSamplePng(), 'Comment', JSON.stringify({ prompt: 'from png', uc: 'bad', steps: 28 }));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(base.slice().buffer, {
      status: 200,
      headers: { 'Content-Type': 'image/png' },
    }));

    const prepared = await prepareSharedImageDownload('/api/local-history/h1/image', 'sample.png', false, {
      prompt: 'from png',
      negativePrompt: 'bad',
      params: {
        model: 'nai-diffusion-5-full',
        vibes: { enabled: true, normalizeStrengths: true, slots: [{ vibeId: 'v1', encodingId: 'e1', informationExtracted: 1, strength: 0.6 }] },
        characterReferences: { enabled: true, slots: [{ assetId: 'c1', type: 'character', strength: 1, fidelity: 1 }] },
      },
    }, 'json');

    expect(prepared.isJson).toBe(true);
    const text = await prepared.blob.text();
    const json = JSON.parse(text);
    expect(json.params.vibes.slots[0].vibeId).toBe('v1');
    expect(json.params.characterReferences.slots[0].assetId).toBe('c1');

    const parsedBack = parseNovelAIMetadata(extractRawMetadataFromJsonText(text));
    expect(parsedBack.importedAtelierMeta?.vibes?.slots[0].vibeId).toBe('v1');
    expect(parsedBack.importedAtelierMeta?.characterReferences?.slots[0].assetId).toBe('c1');
  });
});

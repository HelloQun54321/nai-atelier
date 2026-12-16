import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encode } from 'fast-png';
import {
  buildAtelierReferenceMeta,
  cleanPngForSharing,
  embedAtelierMetaIntoPng,
  prepareSharedImageDownload,
  type AtelierPngReferenceMeta,
} from '../../services/imageSharing';
import { extractAtelierEmbeddedRefImages, extractImageMetadata } from '../../services/pngMetadata.mjs';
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

  it('atRf 二进制块往返读取、去重、清洗剥离且对畸形/超限块安全容错', async () => {
    const base = addITxtChunk(makeSamplePng(), 'Comment', JSON.stringify({ prompt: 'ref img test', steps: 28 }));
    const refBytes1 = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
    const refBytes2 = new Uint8Array([82, 73, 70, 70, 5, 6, 7, 8]);
    const meta: AtelierPngReferenceMeta = {
      v: 1,
      model: 'nai-diffusion-5-full',
      characterReferences: {
        enabled: true,
        slots: [
          { assetId: 'ref-a', assetName: 'A', sourceHash: 'hash-a', embedKey: 'hash-a', type: 'character_style', strength: 1, fidelity: 1 },
          { assetId: 'ref-b', assetName: 'B', sourceHash: 'hash-b', embedKey: 'hash-b', type: 'style', strength: 0.8, fidelity: 1 },
        ],
      },
    };
    // 传入重复 key（hash-a）测试去重，以及合法块测试提取
    const embedded = await embedAtelierMetaIntoPng(base, meta, [
      { key: 'hash-a', mime: 'image/webp', bytes: refBytes1 },
      { key: 'hash-a', mime: 'image/webp', bytes: refBytes2 },
      { key: 'hash-b', mime: 'image/png', bytes: refBytes2 },
    ]);
    // 幂等再次嵌入，不应保留旧块造成重复
    const reEmbedded = await embedAtelierMetaIntoPng(embedded, meta, [
      { key: 'hash-a', mime: 'image/webp', bytes: refBytes1 },
      { key: 'hash-b', mime: 'image/png', bytes: refBytes2 },
    ]);

    const extractedRefs = extractAtelierEmbeddedRefImages(reEmbedded);
    expect(extractedRefs.size).toBe(2);
    expect(extractedRefs.get('hash-a')?.mime).toBe('image/webp');
    expect(Array.from(extractedRefs.get('hash-a')!.bytes)).toEqual(Array.from(refBytes1));
    expect(extractedRefs.get('hash-b')?.mime).toBe('image/png');
    expect(Array.from(extractedRefs.get('hash-b')!.bytes)).toEqual(Array.from(refBytes2));

    // 解析 Meta 应保留 embedKey
    const rawMeta = await extractImageMetadata(reEmbedded);
    const parsed = parseNovelAIMetadata(rawMeta!);
    expect(parsed.importedAtelierMeta?.characterReferences?.slots[0].embedKey).toBe('hash-a');

    // cleanPngForSharing 在 all 与 prompts 两模式下均彻底剥离 atRf 块
    for (const mode of ['all', 'prompts'] as const) {
      const cleaned = await cleanPngForSharing(reEmbedded, '', mode);
      expect(extractAtelierEmbeddedRefImages(cleaned).size).toBe(0);
      expect(new TextDecoder('latin1').decode(cleaned)).not.toContain('atRf');
      expect(new TextDecoder('latin1').decode(cleaned)).not.toContain('ATRF');
    }

    // 伪造畸形 atRf 块（坏 magic）和超限块（> 1.5 MiB）应静默跳过不抛错
    const encoder = new TextEncoder();
    const buildRawChunk = (type: string, data: Uint8Array) => {
      const c = new Uint8Array(data.length + 12);
      const v = new DataView(c.buffer);
      v.setUint32(0, data.length);
      c.set(encoder.encode(type), 4);
      c.set(data, 8);
      v.setUint32(c.length - 4, crc32(c.subarray(4, c.length - 4)));
      return c;
    };
    const badMagic = buildRawChunk('atRf', new Uint8Array([1, 2, 3, 4, 1, 1, 1, 0, 65, 66, 67]));
    const oversized = buildRawChunk('atRf', new Uint8Array(1600 * 1024));
    const corrupted = new Uint8Array(base.length + badMagic.length + oversized.length);
    corrupted.set(base.slice(0, -12), 0);
    corrupted.set(badMagic, base.length - 12);
    corrupted.set(oversized, base.length - 12 + badMagic.length);
    corrupted.set(base.slice(-12), base.length - 12 + badMagic.length + oversized.length);
    expect(extractAtelierEmbeddedRefImages(corrupted).size).toBe(0);
  });

  it('resolveImportedSlots 优先匹配本地无损原图，本地缺失时才用内嵌图自动入库且同 key 只创建一次', async () => {
    const localAsset = {
      id: 'local-1',
      name: 'LocalLossless',
      sourceHash: 'hash-local',
      originalImageUrl: '/api/character-references/local-1/image',
      thumbnailUrl: '/t1',
      defaultStrength: 1,
      defaultFidelity: 1,
      archived: false,
      createdAt: 1,
      updatedAt: 1,
    };
    const createdAsset = {
      id: 'created-2',
      name: 'MissingRef',
      sourceHash: 'hash-webp-recompressed',
      originalImageUrl: '/api/character-references/created-2/image',
      thumbnailUrl: '/t2',
      defaultStrength: 1,
      defaultFidelity: 1,
      archived: false,
      createdAt: 2,
      updatedAt: 2,
    };
    vi.spyOn(characterReferenceService, 'list').mockImplementation(async (_q, archived) => (archived ? [] : [localAsset]));
    const createSpy = vi.spyOn(characterReferenceService, 'create').mockResolvedValue({ item: createdAsset });

    const embeddedImages = new Map<string, { mime: string; bytes: Uint8Array }>([
      ['hash-local', { mime: 'image/webp', bytes: new Uint8Array([1, 2, 3]) }],
      ['hash-missing', { mime: 'image/webp', bytes: new Uint8Array([4, 5, 6]) }],
    ]);

    const result = await characterReferenceService.resolveImportedSlots([
      // 本地哈希命中（即便换了新机器 assetId 不同，也优先复用本地无损原图）
      { assetId: 'other-machine-id', assetName: 'LocalLossless', sourceHash: 'hash-local', embedKey: 'hash-local', type: 'character', strength: 1, fidelity: 1 },
      // 本地缺失的两槽引用同一 embedKey：应只调用一次 create
      { assetId: 'deleted-id', assetName: 'MissingRef', sourceHash: 'hash-missing', embedKey: 'hash-missing', type: 'style', strength: 0.9, fidelity: 0.8 },
      { assetId: 'deleted-id', assetName: 'MissingRef', sourceHash: 'hash-missing', embedKey: 'hash-missing', type: 'costume', strength: 0.7, fidelity: 0.9 },
      // 既不在本地又无内嵌图
      { assetId: 'gone', assetName: 'NoImageRef', type: 'character_style', strength: 1, fidelity: 1 },
    ], embeddedImages);

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0][1]).toBe('MissingRef');
    expect(result.slots).toEqual([
      { assetId: 'local-1', assetName: 'LocalLossless', type: 'character', strength: 1, fidelity: 1 },
      { assetId: 'created-2', assetName: 'MissingRef', type: 'style', strength: 0.9, fidelity: 0.8 },
      { assetId: 'created-2', assetName: 'MissingRef', type: 'costume', strength: 0.7, fidelity: 0.9 },
    ]);
    expect(result.missingNames).toEqual(['NoImageRef']);
  });
});

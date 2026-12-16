
/**
 * NAI 图片元数据提取与解析服务
 *
 * 职责：
 * 1. 从 PNG 文本块或 NovelAI Stealth PNG 中读取原始元数据字符串
 * 2. 将原始字符串解析为结构化的 { prompt, negativePrompt, params } 对象
 *
 * 解析逻辑参照 services/naiModels.ts 与 services/promptUtils.ts 中的模型与常量定义
 */

import { NAIParams, CharacterParams, ImageEditMetadata } from '../types';
import { NAI_QUALITY_TAGS, NAI_UC_PRESETS } from './promptUtils';
import { createUuid } from './id';
import { joinNaiTextPrompt, resolveTransparentWeight, splitNaiTextPrompt } from './transparentBackground.mjs';
import { resolveNaiMetadataModel } from './naiModels';
import { extractAtelierEmbeddedRefImages, extractImageMetadata, extractNovelAiStealthMetadataFromRgba, isWebpWithAlpha } from './pngMetadata.mjs';
import { DEFAULT_NOISE_SCHEDULE, normalizeNoiseSchedule, parseSamplerWithSchedule } from './naiNoiseSchedule.mjs';
import type { ImportedVibeHint } from './vibeService';
import type { ImportedCharacterReferenceHint } from './characterReferenceService';
export { extractNovelAiMetadataFromPng, extractNovelAiStealthMetadataFromRgba } from './pngMetadata.mjs';

// ========== 类型定义 ==========

/** 用于跨组件传递待导入数据的 SessionStorage Key */
export const IMPORT_SESSION_KEY = 'nai_pending_import';

/** 外部素材只投递用户选中的字段，不用默认参数冒充原图配置。 */
export interface PromptFragmentImport {
    mode: 'prompt-fragments';
    artistSampleTarget?: import('./artistSampleDrafts').ArtistSampleTarget;
    /** 外部入口可明确投递文生图，未指定时沿用当前模式。 */
    targetMode?: 'text-to-image';
    /** 恢复原图已知内容；字段取舍时转回片段导入。 */
    fullMetadata?: boolean;
    /** 参数不完整时保留当前未提供的设置。 */
    partialMetadata?: boolean;
    prompt?: string;
    negativePrompt?: string;
    characters?: CharacterParams[];
    replace?: boolean;
    params?: Partial<NAIParams>;
    importSettings?: boolean;
    importSeed?: boolean;
    importModel?: boolean;
}

export interface BaseImageImport {
    mode: 'base-image';
    baseImageUrl: string;
    imageEditOperation: import('../types').ImageEditOperation;
}

/** 安全的 ID 生成器回退 */
const safeUUID = createUuid;

/** parseNovelAIMetadata 返回的结构化解析结果 */
export interface ParsedNAIData {
    /** 正面提示词（已剥离 Quality Tags 后缀） */
    prompt: string;
    /** 负面提示词（已剥离 UC Preset 前缀） */
    negativePrompt: string;
    /** 完整的生成参数（不含 Boilerplate 固定参数） */
    params: NAIParams;
    /** 本工坊局部复制 JSON 携带的字段范围，导入时仅覆盖选中的部分 */
    copyParts?: {
        positive: boolean;
        negative: boolean;
        characters: boolean;
        params: boolean;
    };
    /** 从 PNG AtelierMeta 块或工坊 JSON 快照读取的参考资产线索 */
    importedAtelierMeta?: {
        model?: string;
        vibes?: {
            enabled: boolean;
            normalizeStrengths: boolean;
            slots: ImportedVibeHint[];
        };
        characterReferences?: {
            enabled: boolean;
            slots: ImportedCharacterReferenceHint[];
        };
    };
}

export type ImportMode = 'replace' | 'prompt-only' | 'negative-only' | 'params-only' | 'append-prompt' | 'append-character' | 'image-edit';

export interface PendingImportData extends ParsedNAIData {
    mode?: ImportMode;
    /** 历史／收藏等入口可明确切到文生图。 */
    targetMode?: 'text-to-image';
    basePrompt?: string;
    subjectPrompt?: string;
    modules?: import('../types').PromptModule[];
  sourceInspirationId?: string;
  baseImageUrl?: string;
  parentHistoryId?: string;
  imageEditOperation?: import('../types').ImageEditOperation;
  editMetadata?: ImageEditMetadata;
  reuseEditMask?: boolean;
}

// ========== 常量 / 预编译正则 ==========
const COMPILED_REGEX = {
    Steps: /Steps:\s*([^,]+)/,
    Sampler: /Sampler:\s*([^,]+)/,
    'CFG scale': /CFG scale:\s*([^,]+)/,
    Seed: /Seed:\s*([^,]+)/,
    Size: /Size:\s*([^,]+)/
};

// ========== 文件级元数据提取 ==========

/** 在浏览器端解码带 Alpha 通道的 WebP 并读取 NovelAI Stealth 隐写元数据。 */
const extractWebpStealthMetadataInBrowser = async (bytes: Uint8Array): Promise<string | null> => {
    if (typeof createImageBitmap !== 'function') return null;
    const blob = new Blob([bytes.slice()], { type: 'image/webp' });
    const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        .catch(() => createImageBitmap(blob));
    try {
        const { width, height } = bitmap;
        if (!width || !height || width * height > 40_000_000) return null;
        const canvas = typeof OffscreenCanvas !== 'undefined'
            ? new OffscreenCanvas(width, height)
            : typeof document !== 'undefined'
                ? Object.assign(document.createElement('canvas'), { width, height })
                : null;
        if (!canvas) return null;
        const ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0);
        const imageData = ctx.getImageData(0, 0, width, height);
        return await extractNovelAiStealthMetadataFromRgba(imageData.data, width, height);
    } finally {
        bitmap.close();
    }
};

/** 从 PNG 文件的 `atRf` 二进制块提取内嵌精准参考图（非 PNG 或损坏时安全返回空映射）。 */
export const extractEmbeddedRefImages = async (file: File): Promise<Map<string, { mime: string; bytes: Uint8Array }>> => {
    if (file.type && file.type !== 'image/png') return new Map();
    if (!file.type && !/\.png$/i.test(file.name || '')) return new Map();
    try {
        const buffer = typeof file.arrayBuffer === 'function'
            ? await file.arrayBuffer()
            : await new Response(file).arrayBuffer();
        return extractAtelierEmbeddedRefImages(new Uint8Array(buffer));
    } catch {
        return new Map();
    }
};

/**
 * 从 PNG / WebP / JPEG 文件中提取元数据原始字符串
 * PNG 优先读取标准文本块，未命中时回退到 NovelAI Alpha Stealth 元数据；WebP/JPEG 读取 EXIF UserComment 或 WebP Alpha Stealth
 */
export const extractMetadata = async (file: File): Promise<string | null> => {
    if (file.type && !['image/png', 'image/webp', 'image/jpeg'].includes(file.type)) {
        return null;
    }

    try {
        const arrayBuffer = typeof file.arrayBuffer === 'function'
            ? await file.arrayBuffer()
            : await new Promise<ArrayBuffer>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as ArrayBuffer);
                reader.onerror = () => reject(reader.error);
                reader.readAsArrayBuffer(file);
            });
        const bytes = new Uint8Array(arrayBuffer);
        const direct = await extractImageMetadata(bytes);
        if (direct) return direct;
        if (isWebpWithAlpha(bytes)) {
            return await extractWebpStealthMetadataInBrowser(bytes);
        }
        return null;
    } catch (e) {
        return null;
    }
};

// ========== 核心解析纯函数 ==========

/**
 * 判断纯文本是否为可导入的 NovelAI / Atelier 元数据（有效 JSON 配置或含 `Steps:` 的旧版纯文本参数）。
 * 用于拦截剪贴板中的普通提示词片段，避免被当作旧版完整元数据覆盖当前画风与角色。
 */
export const isImportableMetadataText = (rawText: string): boolean => {
    const trimmed = rawText.trim();
    if (!trimmed) return false;

    if (trimmed.startsWith('{')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                const comment = parsed.Comment ?? parsed.comment;
                if (comment && typeof comment === 'object') return true;
                if (typeof comment === 'string' && comment.trim()) return true;
                if (parsed.atelierCopyParts && typeof parsed.atelierCopyParts === 'object') return true;
                if (parsed.v4_prompt || parsed.v4_negative_prompt) return true;
                if (
                    typeof parsed.prompt === 'string'
                    || typeof parsed.uc === 'string'
                    || parsed.steps != null
                    || typeof parsed.sampler === 'string'
                    || typeof parsed.model === 'string'
                    || parsed.scale != null
                    || parsed.seed != null
                    || parsed.width != null
                    || parsed.height != null
                ) {
                    return true;
                }
                if (typeof parsed.Description === 'string' && parsed.Description.trim()) return true;
                return false;
            }
        } catch {
            // 允许以 NovelAI 强调花括号 `{tag}` 开头的旧版纯文本元数据继续向下检查 `Steps:`。
        }
    }

    return /\bSteps:\s*\d+/i.test(trimmed);
};

/**
 * 从 JSON 文本中提取元数据原始字符串（ChainEditor 导入用）。
 * 优先级：Comment 为对象 → 序列化返回；Comment 为字符串 → 直接返回；
 * 本身就是生成参数 JSON（prompt/steps/v4_prompt/uc）→ 整体返回；
 * Description 字段 → 返回；都不是 → 原样返回（可能本身是纯文本元数据）。
 */
export const extractRawMetadataFromJsonText = (jsonText: string): string => {
    try {
        const json = JSON.parse(jsonText);
        // 工坊「下载生成信息」导出的 JSON 快照：若附带原始 metadata 且 params 含参考信息，把两者无损合并
        if (typeof json.prompt === 'string' && json.params && typeof json.params === 'object' && !Array.isArray(json.params)) {
            if (typeof json.metadata === 'string' && json.metadata.trim().startsWith('{')) {
                try {
                    const metaObj = JSON.parse(json.metadata);
                    if (metaObj && typeof metaObj === 'object' && !Array.isArray(metaObj)) {
                        const existingAtelier = metaObj._atelier_meta && typeof metaObj._atelier_meta === 'object' ? metaObj._atelier_meta : undefined;
                        const mergedAtelier = existingAtelier || (json.params.vibes || json.params.characterReferences ? {
                            v: 1,
                            ...(typeof json.params.model === 'string' ? { model: json.params.model } : {}),
                            ...(json.params.vibes ? { vibes: json.params.vibes } : {}),
                            ...(json.params.characterReferences ? { characterReferences: json.params.characterReferences } : {}),
                        } : undefined);
                        return JSON.stringify({
                            ...metaObj,
                            ...(mergedAtelier ? { _atelier_meta: mergedAtelier } : {}),
                        });
                    }
                } catch {
                    // 回退到下方标准分支
                }
            }
            return JSON.stringify(json);
        }

        const comment = json.Comment ?? json.comment;

        if (comment && typeof comment === 'object') {
            return JSON.stringify(comment);
        }

        if (typeof comment === 'string' && comment.trim()) {
            return comment;
        }

        if (json.prompt || json.steps || json.v4_prompt || json.v4_negative_prompt || json.uc || json.atelierCopyParts || json.model) {
            return JSON.stringify(json);
        }

        if (typeof json.Description === 'string' && json.Description.trim()) {
            return json.Description;
        }
    } catch {
        // 非 JSON：原样返回，交给后续的纯文本元数据解析
    }

    return jsonText;
};

/**
 * 将 NovelAI 元数据原始字符串解析为结构化对象
 *
 * 支持两种输入格式：
 * - JSON 格式（V3/V4/V4.5 现代格式）
 * - Legacy 纯文本格式（旧版 "prompt... Negative prompt: ... Steps: ..." 格式）
 *
 * 解析完成后自动执行：
 * 1. Quality Tags 后缀侦测与剥离
 * 2. UC Preset 前缀降序严格匹配与剥离
 *
 * @param rawMetadata - 从 PNG tEXt chunk 读取的原始字符串
 * @param baseParams  - 可选的基础参数，用于合并缺省值
 * @returns 结构化的解析结果
 */
export const parseNovelAIMetadata = (
    rawMetadata: string,
    baseParams?: Partial<NAIParams>,
    metadataModelMappings?: Record<string, string>,
): ParsedNAIData => {
    // 默认参数基底
    const defaultParams: NAIParams = {
        width: 832,
        height: 1216,
        steps: 28,
        scale: 5,
        sampler: 'k_euler_ancestral',
        seed: undefined,
        qualityToggle: true,
        ucPreset: 4,
        characters: [],
        useCoords: false,
        variety: false,
        cfgRescale: 0,
        ...baseParams,
        noiseSchedule: normalizeNoiseSchedule(baseParams?.noiseSchedule ?? DEFAULT_NOISE_SCHEDULE),
    };

    let prompt: string = rawMetadata;
    let negative: string = '';
    const newParams: NAIParams = { ...defaultParams };
    let copyParts: ParsedNAIData['copyParts'];
    let importedAtelierMeta: ParsedNAIData['importedAtelierMeta'];
    let explicitQualityToggle: boolean | undefined;
    let explicitUcPreset: number | undefined;

    // ---- 格式分流 ----
    if (rawMetadata.trim().startsWith('{')) {
        // === JSON 路线（V3/V4/V4.5） ===
        try {
            const json = JSON.parse(rawMetadata);
            prompt = '';

            if (json.atelierCopyParts && typeof json.atelierCopyParts === 'object') {
                copyParts = {
                    positive: Boolean(json.atelierCopyParts.positive),
                    negative: Boolean(json.atelierCopyParts.negative),
                    characters: Boolean(json.atelierCopyParts.characters),
                    params: Boolean(json.atelierCopyParts.params),
                };
            }
            if (typeof json.qualityToggle === 'boolean') explicitQualityToggle = json.qualityToggle;
            if (typeof json.ucPreset === 'number' && Number.isInteger(json.ucPreset) && json.ucPreset >= 0 && json.ucPreset <= 4) {
                explicitUcPreset = json.ucPreset;
            }

            // 基础字段提取
            if (typeof json.prompt === 'string') prompt = json.prompt;
            if (json.uc) negative = json.uc;
            else if (typeof json.negativePrompt === 'string') negative = json.negativePrompt;
            const jsonParams = json.params && typeof json.params === 'object' && !Array.isArray(json.params) ? json.params : null;
            if (jsonParams) {
                for (const key of ['model', 'width', 'height', 'steps', 'scale', 'sampler', 'noiseSchedule', 'seed', 'cfgRescale', 'qualityToggle', 'ucPreset', 'useCoords', 'variety', 'transparent', 'transparentWeight', 'alphaMode'] as const) {
                    if (jsonParams[key] !== undefined && json[key] === undefined) {
                        (newParams as unknown as Record<string, unknown>)[key] = jsonParams[key];
                    }
                }
                if (Array.isArray(jsonParams.characters) && !json.v4_prompt) {
                    newParams.characters = jsonParams.characters;
                }
            }
            if (json.steps != null) newParams.steps = json.steps;
            if (json.scale != null) newParams.scale = json.scale;
            if (json.seed != null && json.seed !== 0) newParams.seed = json.seed;
            if (json.sampler) {
                const parsed = parseSamplerWithSchedule(json.sampler);
                if (parsed.sampler) newParams.sampler = parsed.sampler;
                if (parsed.noiseSchedule) newParams.noiseSchedule = parsed.noiseSchedule;
            }
            if (json.noise_schedule != null || json.noiseSchedule != null) {
                newParams.noiseSchedule = normalizeNoiseSchedule(json.noise_schedule ?? json.noiseSchedule);
            }
            // 官方图片通常只记录模型展示名与哈希；精确映射由网关从官方前端同步。
            const importedModel = resolveNaiMetadataModel(json, metadataModelMappings);
            if (importedModel) newParams.model = importedModel;
            if (Array.isArray(json.reference_image_multiple)) {
                const encodings = json.reference_image_multiple;
                if (encodings.length > 16 || encodings.some((value: unknown) => typeof value !== 'string')) throw new Error('图片中的 Vibe 编码列表无效');
                const strengths = encodings.map((_: unknown, index: number) => json.reference_strength_multiple?.[index] ?? 0.6);
                if (strengths.some((value: unknown) => typeof value !== 'number' || !Number.isFinite(value))) throw new Error('图片中的 Vibe 强度无效');
                const total = strengths.reduce((sum: number, value: number) => sum + Math.abs(value), 0);
                newParams.vibes = { enabled: encodings.length > 0, slots: [],
                    normalizeStrengths: typeof json.normalize_reference_strength_multiple === 'boolean' ? json.normalize_reference_strength_multiple : total <= 1.01,
                    ...(encodings.length ? { embedded: { model: importedModel || '', encodings, strengths,
                        ...(Array.isArray(json.reference_information_extracted_multiple) ? { information: json.reference_information_extracted_multiple } : {}) } } : {}) };
            }
            const rawAtelierMeta = (json._atelier_meta && typeof json._atelier_meta === 'object' && !Array.isArray(json._atelier_meta) && json._atelier_meta.v === 1)
                ? json._atelier_meta
                : (jsonParams && (jsonParams.vibes || jsonParams.characterReferences)
                    ? {
                        model: typeof jsonParams.model === 'string' ? jsonParams.model : undefined,
                        vibes: jsonParams.vibes,
                        characterReferences: jsonParams.characterReferences,
                    }
                    : null);
            if (rawAtelierMeta) {
                const metaModel = typeof rawAtelierMeta.model === 'string' && rawAtelierMeta.model.trim()
                    ? rawAtelierMeta.model.trim()
                    : (importedModel || newParams.model || '');
                if (metaModel && !importedModel) newParams.model = metaModel;
                const parsedMeta: NonNullable<ParsedNAIData['importedAtelierMeta']> = {
                    ...(metaModel ? { model: metaModel } : {}),
                };
                if (rawAtelierMeta.vibes && typeof rawAtelierMeta.vibes === 'object' && Array.isArray(rawAtelierMeta.vibes.slots)) {
                    const vibeSlots: ImportedVibeHint[] = rawAtelierMeta.vibes.slots
                        .filter((slot: unknown): slot is Record<string, unknown> => Boolean(slot && typeof slot === 'object'))
                        .slice(0, 16)
                        .map((slot: Record<string, unknown>) => ({
                            ...(typeof slot.vibeId === 'string' ? { vibeId: slot.vibeId } : {}),
                            ...(typeof slot.vibeName === 'string' ? { vibeName: slot.vibeName } : {}),
                            ...(typeof slot.encodingId === 'string' ? { encodingId: slot.encodingId } : {}),
                            ...(typeof slot.encodingHash === 'string' ? { encodingHash: slot.encodingHash } : {}),
                            ...(typeof slot.model === 'string' ? { model: slot.model } : {}),
                            informationExtracted: typeof slot.informationExtracted === 'number' && Number.isFinite(slot.informationExtracted) ? slot.informationExtracted : 1,
                            ...(typeof slot.informationKnown === 'boolean' ? { informationKnown: slot.informationKnown } : {}),
                            strength: typeof slot.strength === 'number' && Number.isFinite(slot.strength) ? slot.strength : 0.6,
                            ...(typeof slot.effectiveStrength === 'number' && Number.isFinite(slot.effectiveStrength) ? { effectiveStrength: slot.effectiveStrength } : {}),
                            ...(typeof slot.encoding === 'string' && slot.encoding ? { encoding: slot.encoding } : {}),
                        }));
                    if (vibeSlots.length) {
                        const enabled = Boolean(rawAtelierMeta.vibes.enabled);
                        const normalizeStrengths = Boolean(rawAtelierMeta.vibes.normalizeStrengths);
                        parsedMeta.vibes = { enabled, normalizeStrengths, slots: vibeSlots };
                        const embeddedSlots = vibeSlots.filter(slot => Boolean(slot.encoding));
                        if (!newParams.vibes && embeddedSlots.length === vibeSlots.length) {
                            const embeddedModel = embeddedSlots.find(s => s.model)?.model || metaModel || baseParams?.model || '';
                            newParams.vibes = {
                                enabled,
                                slots: [],
                                normalizeStrengths,
                                embedded: {
                                    model: embeddedModel,
                                    encodings: embeddedSlots.map(s => s.encoding!),
                                    strengths: embeddedSlots.map(s => s.strength),
                                    information: embeddedSlots.map(s => s.informationExtracted),
                                },
                            };
                        }
                    }
                }
                if (rawAtelierMeta.characterReferences && typeof rawAtelierMeta.characterReferences === 'object' && Array.isArray(rawAtelierMeta.characterReferences.slots)) {
                    const refSlots: ImportedCharacterReferenceHint[] = rawAtelierMeta.characterReferences.slots
                        .filter((slot: unknown): slot is Record<string, unknown> => Boolean(slot && typeof slot === 'object'))
                        .slice(0, 16)
                        .map((slot: Record<string, unknown>) => ({
                            ...(typeof slot.assetId === 'string' ? { assetId: slot.assetId } : {}),
                            ...(typeof slot.assetName === 'string' ? { assetName: slot.assetName } : {}),
                            ...(typeof slot.sourceHash === 'string' ? { sourceHash: slot.sourceHash } : {}),
                            ...(typeof slot.embedKey === 'string' ? { embedKey: slot.embedKey } : {}),
                            type: (['character', 'style', 'costume', 'character_style', 'delta'].includes(String(slot.type)) ? String(slot.type) : 'character_style') as ImportedCharacterReferenceHint['type'],
                            ...(typeof slot.preferSameOutfit === 'boolean' ? { preferSameOutfit: slot.preferSameOutfit } : {}),
                            strength: typeof slot.strength === 'number' && Number.isFinite(slot.strength) ? slot.strength : 1,
                            fidelity: typeof slot.fidelity === 'number' && Number.isFinite(slot.fidelity) ? slot.fidelity : 1,
                            ...(typeof slot.informationExtracted === 'number' && Number.isFinite(slot.informationExtracted) ? { informationExtracted: slot.informationExtracted } : {}),
                        }));
                    if (refSlots.length) {
                        parsedMeta.characterReferences = {
                            enabled: Boolean(rawAtelierMeta.characterReferences.enabled),
                            slots: refSlots,
                        };
                    }
                }
                if (parsedMeta.vibes || parsedMeta.characterReferences) {
                    importedAtelierMeta = parsedMeta;
                }
            }
            if (json.width != null) newParams.width = json.width;
            if (json.height != null) newParams.height = json.height;
            if (json.tag_hint_transparent_background === true || json.transparent === true) {
                newParams.transparent = true;
                newParams.alphaMode = json.straight_alpha === false ? 'premultiplied' : 'straight';
            } else {
                newParams.transparent = false;
                if (typeof json.straight_alpha === 'boolean') {
                    newParams.alphaMode = json.straight_alpha === false ? 'premultiplied' : 'straight';
                }
            }

            // Variety+ 开关（通过 skip_cfg_above_sigma 探测）
            if (json.skip_cfg_above_sigma !== undefined && json.skip_cfg_above_sigma !== null) {
                newParams.variety = true;
            } else {
                newParams.variety = false;
            }

            // CFG Rescale
            if (json.cfg_rescale !== undefined) {
                newParams.cfgRescale = json.cfg_rescale;
            }

            // V4 结构化 Prompt 解析
            if (json.v4_prompt) {
                const v4 = json.v4_prompt;

                // base_caption 覆盖顶层 prompt
                if (typeof v4.caption?.base_caption === 'string') {
                    prompt = v4.caption.base_caption;
                }

                // 手控坐标开关
                if (v4.use_coords !== undefined) {
                    newParams.useCoords = v4.use_coords;
                }

                // 角色列表提取
                newParams.characters = [];
                if (v4.caption?.char_captions && Array.isArray(v4.caption.char_captions)) {
                    newParams.characters = v4.caption.char_captions.map((cc: any): CharacterParams => ({
                        id: safeUUID(),
                        ...(typeof cc.char_name === 'string' && cc.char_name.trim() ? { name: cc.char_name.trim() } : {}),
                        prompt: cc.char_caption || '',
                        x: cc.centers?.[0]?.x ?? 0.5,
                        y: cc.centers?.[0]?.y ?? 0.5,
                    }));
                }
            } else {
                newParams.characters = [];
            }

            // V4 负面提示词结构化解析
            if (json.v4_negative_prompt) {
                const v4Neg = json.v4_negative_prompt;

                // base_caption 覆盖全局负面
                if (typeof v4Neg.caption?.base_caption === 'string') {
                    negative = v4Neg.caption.base_caption;
                }

                // 角色专属负面配对（严格按索引下标）
                if (
                    newParams.characters &&
                    newParams.characters.length > 0 &&
                    v4Neg.caption?.char_captions &&
                    Array.isArray(v4Neg.caption.char_captions)
                ) {
                    newParams.characters.forEach((char, idx) => {
                        const negCharCap = v4Neg.caption.char_captions[idx];
                        if (negCharCap && negCharCap.char_caption) {
                            char.negativePrompt = negCharCap.char_caption;
                        }
                    });
                }
            }
            // 使用最终 base_caption 恢复权重，不继承导入前草稿的旧值或 Text: 中的字面标签。
            newParams.transparentWeight = resolveTransparentWeight(json.transparentWeight, prompt);
        } catch (e) {
            if (e instanceof Error && e.message.startsWith('图片中的 Vibe')) throw e;
            console.error('JSON 元数据解析失败，回退到原始字符串', e);
        }
    } else {
        // === Legacy 纯文本路线 ===
        const negIndex = rawMetadata.indexOf('Negative prompt:');
        const stepsIndex = rawMetadata.indexOf('Steps:');

        if (stepsIndex !== -1) {
            const paramStr = rawMetadata.substring(stepsIndex);
            const getVal = (key: keyof typeof COMPILED_REGEX): string | null => {
                const match = paramStr.match(COMPILED_REGEX[key]);
                return match ? match[1].trim() : null;
            };

            const steps = getVal('Steps');
            const sampler = getVal('Sampler');
            const scale = getVal('CFG scale');
            const seed = getVal('Seed');
            const size = getVal('Size');

            if (steps) newParams.steps = parseInt(steps);
            if (sampler) {
                const parsed = parseSamplerWithSchedule(sampler);
                if (parsed.sampler) newParams.sampler = parsed.sampler;
                if (parsed.noiseSchedule) newParams.noiseSchedule = parsed.noiseSchedule;
            }
            if (scale) newParams.scale = parseFloat(scale);
            if (seed) newParams.seed = parseInt(seed);
            if (size) {
                const [w, h] = size.split('x').map(Number);
                if (w && h) {
                    newParams.width = w;
                    newParams.height = h;
                }
            }

            if (negIndex !== -1 && negIndex < stepsIndex) {
                prompt = rawMetadata.substring(0, negIndex).trim();
                negative = rawMetadata.substring(negIndex + 16, stepsIndex).trim();
            } else {
                prompt = rawMetadata.substring(0, stepsIndex).trim();
            }
        }
        newParams.characters = [];
    }

    // ========== 后处理：隐式参数逆向反推 ==========

    // 1. Quality Tags 后缀侦测与剥离
    const promptParts = splitNaiTextPrompt(prompt);
    if (promptParts.description.endsWith(NAI_QUALITY_TAGS)) {
        newParams.qualityToggle = true;
        prompt = joinNaiTextPrompt(promptParts.description.slice(0, -NAI_QUALITY_TAGS.length), promptParts.text);
    } else if (explicitQualityToggle !== undefined) {
        newParams.qualityToggle = explicitQualityToggle;
    } else {
        newParams.qualityToggle = false;
    }

    // 2. UC Preset 前缀降序严格匹配与剥离
    //    顺序关键：3(Human) -> 2(Furry) -> 1(Light) -> 0(Heavy)
    //    因为 Human(3) 的内容包含 Heavy(0) 的前缀，必须先检验长串
    newParams.ucPreset = explicitUcPreset ?? 4; // 默认 None
    const checkOrder = [3, 2, 1, 0] as const;

    for (const id of checkOrder) {
        const presetStr = NAI_UC_PRESETS[id];
        if (negative.startsWith(presetStr)) {
            newParams.ucPreset = id;
            negative = negative.substring(presetStr.length);
            break;
        }
    }

    return {
        prompt,
        negativePrompt: negative,
        params: newParams,
        ...(copyParts ? { copyParts } : {}),
        ...(importedAtelierMeta ? { importedAtelierMeta } : {}),
    };
};

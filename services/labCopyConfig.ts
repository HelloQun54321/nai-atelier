import type { CharacterParams, NAIParams } from '../types';
import { compileCharacterContent } from './characterPrompts';
import { getNaiModelDisplayLabel, isNaiMediumModel } from './naiModels';

export type LabCopyFormat = 'text' | 'json';

export interface LabCopySelection {
  positive: boolean;
  negative: boolean;
  characters: boolean;
  params: boolean;
}

export interface LabCopyPreference extends LabCopySelection {
  format: LabCopyFormat;
}

export interface LabCopyCharacterSnapshot {
  name?: string;
  prompt: string;
  negativePrompt: string;
  x: number;
  y: number;
}

export interface LabCopySnapshot {
  positive: string;
  negative: string;
  characters: LabCopyCharacterSnapshot[];
  useCoords: boolean;
  params: NAIParams;
}

export const LAB_COPY_PREFERENCE_KEY = 'nai_lab_copy_preference';

export const DEFAULT_LAB_COPY_PREFERENCE: LabCopyPreference = {
  positive: true,
  negative: true,
  characters: true,
  params: true,
  format: 'text',
};

const UC_PRESET_LABELS: Record<number, string> = {
  0: 'Heavy',
  1: 'Light',
  2: 'Furry',
  3: 'Human',
  4: 'None',
};

export const readLabCopyPreference = (): LabCopyPreference => {
  try {
    const raw = localStorage.getItem(LAB_COPY_PREFERENCE_KEY);
    if (!raw) return { ...DEFAULT_LAB_COPY_PREFERENCE };
    const parsed = JSON.parse(raw) as Partial<LabCopyPreference>;
    return {
      positive: typeof parsed.positive === 'boolean' ? parsed.positive : DEFAULT_LAB_COPY_PREFERENCE.positive,
      negative: typeof parsed.negative === 'boolean' ? parsed.negative : DEFAULT_LAB_COPY_PREFERENCE.negative,
      characters: typeof parsed.characters === 'boolean' ? parsed.characters : DEFAULT_LAB_COPY_PREFERENCE.characters,
      params: typeof parsed.params === 'boolean' ? parsed.params : DEFAULT_LAB_COPY_PREFERENCE.params,
      format: parsed.format === 'json' ? 'json' : 'text',
    };
  } catch {
    return { ...DEFAULT_LAB_COPY_PREFERENCE };
  }
};

export const saveLabCopyPreference = (preference: LabCopyPreference): void => {
  try {
    localStorage.setItem(LAB_COPY_PREFERENCE_KEY, JSON.stringify(preference));
  } catch {
    /* 存储不可用时仅保留当前会话状态。 */
  }
};

/** 收集当前实验室模式可复制的规范化快照：仅保留已启用且有内容的角色。 */
export const buildLabCopySnapshot = (input: {
  positive: string;
  negative: string;
  params: NAIParams;
}): LabCopySnapshot => {
  const { params } = input;
  const negativeLocked = isNaiMediumModel(params.model);
  const legacyNegatives = (params as NAIParams & { _characterSectionsNegatives?: Record<string, unknown> })._characterSectionsNegatives;
  const characters: LabCopyCharacterSnapshot[] = [];

  for (const character of (params.characters || []) as CharacterParams[]) {
    if (character.enabled === false) continue;
    const compiled = compileCharacterContent(character, legacyNegatives);
    const prompt = (compiled.prompt || '').trim();
    const negativePrompt = negativeLocked ? '' : (compiled.negativePrompt || '').trim();
    if (!prompt && !negativePrompt) continue;
    characters.push({
      ...(character.name?.trim() ? { name: character.name.trim() } : {}),
      prompt,
      negativePrompt,
      x: typeof character.x === 'number' && Number.isFinite(character.x) ? character.x : 0.5,
      y: typeof character.y === 'number' && Number.isFinite(character.y) ? character.y : 0.5,
    });
  }

  return {
    positive: (input.positive || '').trim(),
    negative: negativeLocked ? '' : (input.negative || '').trim(),
    characters,
    useCoords: params.useCoords === true,
    params,
  };
};

export const hasLabCopyableContent = (snapshot: LabCopySnapshot, selection: LabCopySelection): boolean => (
  (selection.positive && Boolean(snapshot.positive))
  || (selection.negative && Boolean(snapshot.negative))
  || (selection.characters && snapshot.characters.length > 0)
  || selection.params
);

const formatCoord = (value: number): string => String(Math.round(value * 100) / 100);

/** 格式化为可读文本，适合发人、存笔记或交外部 AI 讨论。 */
export const formatLabCopyAsText = (snapshot: LabCopySnapshot, selection: LabCopySelection): string => {
  const blocks: string[] = [];

  if (selection.positive && snapshot.positive) {
    blocks.push(`正面：\n${snapshot.positive}`);
  }

  if (selection.negative && snapshot.negative) {
    blocks.push(`负面：\n${snapshot.negative}`);
  }

  if (selection.characters && snapshot.characters.length > 0) {
    for (const [index, character] of snapshot.characters.entries()) {
      const meta = [
        character.name || '',
        snapshot.useCoords ? `坐标 ${formatCoord(character.x)}, ${formatCoord(character.y)}` : '',
      ].filter(Boolean).join('，');
      const title = meta ? `角色 ${index + 1}（${meta}）` : `角色 ${index + 1}`;
      const lines: string[] = [];
      if (character.prompt) lines.push(`${title}：\n${character.prompt}`);
      if (character.negativePrompt) {
        lines.push(`${character.prompt ? `${title} 负面` : `${title}（负面）`}：\n${character.negativePrompt}`);
      }
      if (lines.length) blocks.push(lines.join('\n'));
    }
  }

  if (selection.params) {
    const { params } = snapshot;
    const parts: string[] = [
      `模型：${getNaiModelDisplayLabel(params.model)}`,
      `尺寸：${params.width}×${params.height}`,
      `步数：${params.steps}`,
      `CFG：${params.scale}`,
      `采样器：${params.sampler}${params.noiseSchedule ? ` (${params.noiseSchedule})` : ''}`,
    ];
    if (params.seed != null && params.seed !== 0) parts.push(`Seed：${params.seed}`);
    if (params.cfgRescale) parts.push(`CFG Rescale：${params.cfgRescale}`);
    if (params.variety) parts.push('Variety+：开');
    if (params.transparent) parts.push('透明背景：开');
    parts.push(`画质词：${params.qualityToggle === false ? '关' : '开'}`);
    if (params.ucPreset != null && params.ucPreset !== 4) {
      parts.push(`负面预设：${UC_PRESET_LABELS[params.ucPreset] ?? params.ucPreset}`);
    }
    blocks.push(`参数：\n${parts.join(' · ')}`);
  }

  return blocks.join('\n\n');
};

/** 格式化为兼容 NovelAI 且支持本工坊「从剪贴板导入」局部无损恢复的 JSON。 */
export const formatLabCopyAsJson = (snapshot: LabCopySnapshot, selection: LabCopySelection): string => {
  const payload: Record<string, unknown> = {
    atelierCopyParts: {
      positive: Boolean(selection.positive),
      negative: Boolean(selection.negative),
      characters: Boolean(selection.characters),
      params: Boolean(selection.params),
    },
  };

  if (selection.positive) {
    payload.prompt = snapshot.positive;
  }

  if (selection.negative) {
    payload.uc = snapshot.negative;
  }

  if (selection.positive || selection.characters) {
    const caption: Record<string, unknown> = {};
    if (selection.positive) caption.base_caption = snapshot.positive;
    if (selection.characters) {
      caption.char_captions = snapshot.characters.map(character => ({
        char_caption: character.prompt,
        centers: [{ x: character.x, y: character.y }],
        ...(character.name ? { char_name: character.name } : {}),
      }));
    }
    payload.v4_prompt = {
      caption,
      ...(selection.characters ? { use_coords: snapshot.useCoords } : {}),
      use_order: true,
    };
  }

  if (selection.negative || selection.characters) {
    const negCaption: Record<string, unknown> = {};
    if (selection.negative) negCaption.base_caption = snapshot.negative;
    if (selection.characters) {
      negCaption.char_captions = snapshot.characters.map(character => ({
        char_caption: character.negativePrompt,
        centers: [{ x: character.x, y: character.y }],
      }));
    }
    payload.v4_negative_prompt = {
      caption: negCaption,
    };
  }

  if (selection.params) {
    const { params } = snapshot;
    if (params.model) payload.model = params.model;
    payload.width = params.width;
    payload.height = params.height;
    payload.steps = params.steps;
    payload.scale = params.scale;
    payload.sampler = params.sampler;
    if (params.noiseSchedule) payload.noise_schedule = params.noiseSchedule;
    if (params.seed != null && params.seed !== 0) payload.seed = params.seed;
    payload.cfg_rescale = params.cfgRescale ?? 0;
    payload.skip_cfg_above_sigma = params.variety ? 19 : null;
    payload.qualityToggle = params.qualityToggle !== false;
    payload.ucPreset = params.ucPreset ?? 4;
    if (params.transparent) {
      payload.transparent = true;
      payload.straight_alpha = params.alphaMode !== 'premultiplied';
      if (params.transparentWeight != null) payload.transparentWeight = params.transparentWeight;
    }
  }

  return JSON.stringify(payload, null, 2);
};

export const formatLabCopyContent = (
  snapshot: LabCopySnapshot,
  selection: LabCopySelection,
  format: LabCopyFormat,
): string => (format === 'json' ? formatLabCopyAsJson(snapshot, selection) : formatLabCopyAsText(snapshot, selection));

export const describeLabCopySelection = (selection: LabCopySelection): string => {
  const labels: string[] = [];
  if (selection.positive) labels.push('全局正面');
  if (selection.negative) labels.push('全局负面');
  if (selection.characters) labels.push('所有角色');
  if (selection.params) labels.push('生成参数');
  return labels.join('、');
};

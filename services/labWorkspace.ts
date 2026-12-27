import { isCreativeSectionKey } from './promptPurposes.mjs';
import { CharacterParams, GenerationMode, ImageEditCanvasExpansion, ImageEditOperation, LabImageEditDraft, LabSectionLocks, LabTrajectoryOrigins, LabWorkspaceSession, NAIParams, PromptSections } from '../types';
import { normalizeMinimumContextArea } from './imageEdit';
import { getDefaultStepsForModel } from './naiModels';
import { clampCharacterCoordinate, compileCharacterContent, nextDefaultCharacterName } from './characterPrompts';
import { getEditableGlobalNegative, getGlobalPromptSectionKeys } from './promptUtils';
import { normalizeTransparentWeight } from './transparentBackground.mjs';
import { DEFAULT_NOISE_SCHEDULE, normalizeNoiseSchedule } from './naiNoiseSchedule.mjs';
import { DEFAULT_GENERATION_MEMORY_PREFERENCES, type GenerationMemoryPreferences } from './appearancePreferences';
import { createUuid } from './id';
import { validTrajectoryId } from './labTrajectory';

const SESSION_PREFIX = 'nai-lab-workspace-v1:';
const ASSET_DB_NAME = 'NAI_Lab_Workspace_DB';
const ASSET_STORE_NAME = 'assets';
const ASSET_DB_VERSION = 3;

const emptyExpansion: ImageEditCanvasExpansion = { top: 0, right: 0, bottom: 0, left: 0 };

const normalizeWorkspaceLocks = (locks?: Partial<LabSectionLocks> | null): LabSectionLocks | undefined => {
  if (!locks || typeof locks !== 'object') return undefined;
  const next: LabSectionLocks = {};
  if (locks.positive === true) next.positive = true;
  if (locks.negative === true) next.negative = true;
  if (locks.references === true) next.references = true;
  if (locks.params === true) next.params = true;
  return Object.keys(next).length ? next : undefined;
};

/** 实验室空稿默认的一个空白角色槽（可写提示词，坐标居中，固化不重号的默认名称）。 */
export const createBlankLabCharacter = (existingCharacters: CharacterParams[] = []): CharacterParams => ({
    id: createUuid(),
    name: nextDefaultCharacterName(existingCharacters),
    prompt: '',
    x: 0.5,
    y: 0.5,
});

/** 实验室重置与新建会话共用的默认参数：832×1216（约百万像素免费面积上限）、随机种子、UC 预设 None；步数跟随默认模型（未设置模型时按 V4.5 为 28 步）；默认带一个空白角色。 */
export const LAB_DEFAULT_PARAMS: NAIParams = {
    width: 832,
    height: 1216,
    steps: getDefaultStepsForModel(),
    scale: 5,
    sampler: 'k_euler_ancestral',
    noiseSchedule: DEFAULT_NOISE_SCHEDULE,
    seed: undefined,
    qualityToggle: true,
    ucPreset: 4,
    characters: [{ id: 'lab-blank-character', prompt: '', x: 0.5, y: 0.5 }],
    useCoords: false,
};

/** 生成模式的中文名，用于重置确认弹窗与提示语。 */
export const getLabModeLabel = (mode: GenerationMode): string => (
    mode === 'text-to-image' ? '文生图' : mode === 'image-to-image' ? '图生图' : mode === 'inpaint' ? '局部重绘' : '扩图'
);

/** 保留旧栏与动态目录的字符串原文；全为空时视为尚未使用分栏。 */
export const normalizePromptSections = (sections?: Partial<PromptSections> | null): PromptSections | undefined => {
    if (!sections || typeof sections !== 'object') return undefined;
    const next: PromptSections = {
        appearance: String(sections.appearance ?? ''),
        wardrobe: String(sections.wardrobe ?? ''),
        pose: String(sections.pose ?? ''),
        scene: String(sections.scene ?? ''),
        camera: String(sections.camera ?? ''),
        extra: String(sections.extra ?? ''),
    };
    if (typeof sections.presentation === 'string') next.presentation = sections.presentation;
    for (const key of getGlobalPromptSectionKeys(sections)) {
        if (isCreativeSectionKey(key) && typeof sections[key] === 'string') next[key] = sections[key];
    }
    /* 分类负面同样只跟随有内容的栏 */
    const negatives = (sections as { sectionNegatives?: Record<string, unknown> }).sectionNegatives;
    if (negatives && typeof negatives === 'object') {
        const keptNegatives: Record<string, string> = {};
        for (const key of getGlobalPromptSectionKeys(next)) {
            if (!next[key]?.trim()) continue;
            const value = String(negatives[key] || '').trim();
            if (value) keptNegatives[key] = value;
        }
        if (Object.keys(keptNegatives).length) next.sectionNegatives = keptNegatives;
    }
    /* 来源快照跟着栏位走：内容被清空的栏，其来源也一并丢弃 */
    const meta = (sections as { sectionMeta?: Record<string, unknown> }).sectionMeta;
    if (meta && typeof meta === 'object') {
        const kept: Record<string, unknown> = {};
        for (const key of getGlobalPromptSectionKeys(next)) {
            if (!next[key]?.trim()) continue;
            const entry = meta[key];
            if (entry && typeof entry === 'object') kept[key] = { ...(entry as Record<string, unknown>) };
        }
        if (Object.keys(kept).length) next.sectionMeta = kept as PromptSections['sectionMeta'];
    }
    return Object.values(next).some(value => String(value).trim()) ? next : undefined;
};

/** 旧栏保持固定顺序，再合入动态目录正文；合并值写入 variableValues.subject。 */
export const mergePromptSections = (sections?: Partial<PromptSections> | null): string =>
    getGlobalPromptSectionKeys(sections).map(key => sections?.[key]?.trim()).filter(Boolean).join(', ');

/** 助手或完整配置可能只改合并文本；无法对应时保留原文，不用旧分栏覆盖新内容。 */
export const resolvePromptSections = (sections: PromptSections | null | undefined, subject: string): PromptSections => {
    const normalized = normalizePromptSections(sections);
    return normalized && mergePromptSections(normalized) === subject.trim()
        ? normalized : { appearance: '', wardrobe: '', pose: '', scene: '', camera: '', extra: subject };
};

/** 剥离仅属于历史记录的临时字段（编辑上下文与出口耗时），防止跨次生成或导入时泄漏。 */
export const stripTransientHistoryParams = <T extends Partial<NAIParams> | null | undefined>(params: T): T => {
  if (!params || typeof params !== 'object') return params;
  const record = params as Record<string, unknown>;
  if (!('_local_edit' in record) && !('_local_trajectory' in record) && !('_local_generation_duration_ms' in record)) return params;
  const { _local_edit: _ignoredEdit, _local_trajectory: _ignoredTrajectory, _local_generation_duration_ms: _ignoredDuration, ...rest } = record;
  return rest as T;
};

export const normalizeParams = (params?: Partial<NAIParams> | null): NAIParams => {
  const safe = stripTransientHistoryParams(params && typeof params === 'object' ? params : {});
  return {
    ...LAB_DEFAULT_PARAMS,
    ...safe,
    ...(safe.transparentWeight !== undefined ? { transparentWeight: normalizeTransparentWeight(safe.transparentWeight) } : {}),
    width: Number(safe.width) || LAB_DEFAULT_PARAMS.width,
    height: Number(safe.height) || LAB_DEFAULT_PARAMS.height,
    steps: Number(safe.steps) || LAB_DEFAULT_PARAMS.steps,
    scale: Number(safe.scale) || LAB_DEFAULT_PARAMS.scale,
    sampler: safe.sampler || LAB_DEFAULT_PARAMS.sampler,
    noiseSchedule: normalizeNoiseSchedule(safe.noiseSchedule ?? LAB_DEFAULT_PARAMS.noiseSchedule),
    useCoords: safe.useCoords === true,
    characters: Array.isArray(safe.characters)
      ? safe.characters.map(character => ({ ...character,
        x: clampCharacterCoordinate(character.x), y: clampCharacterCoordinate(character.y),
      }))
      : LAB_DEFAULT_PARAMS.characters!.map(character => ({
        ...character,
        id: createUuid(),
        x: clampCharacterCoordinate(character.x),
        y: clampCharacterCoordinate(character.y),
      })),
    vibes: safe.vibes ? {
      ...safe.vibes,
      slots: Array.isArray(safe.vibes.slots) ? safe.vibes.slots.map(slot => ({ ...slot })) : [],
    } : undefined,
    characterReferences: safe.characterReferences ? {
      ...safe.characterReferences,
      slots: Array.isArray(safe.characterReferences.slots) ? safe.characterReferences.slots.map(slot => ({ ...slot })) : [],
    } : undefined,
    // 提示词分栏原文必须跟着 params 一起走：导入、创作助手草稿与工作区会话都会整包替换 params，
    // 这里兜底保留，避免四栏内容在一次 setParams 后丢失。
    _promptSections: normalizePromptSections(safe._promptSections),
  };
};

const cloneParams = (params: NAIParams): NAIParams => normalizeParams(params);

export const createLabImageEditDraft = (
  operation: ImageEditOperation,
  prompt: string,
  negativePrompt: string,
  params: NAIParams,
  patch: Partial<LabImageEditDraft> = {},
): LabImageEditDraft => ({
  prompt,
  negativePrompt,
  params: cloneParams(params),
  imageToImageSizeMode: 'original',
  strength: operation === 'image-to-image' ? 0.7 : 1,
  noise: 0,
  colorCorrect: false,
  brushSize: 64,
  focused: operation === 'inpaint',
  minimumContextArea: 64,
  expansion: { ...emptyExpansion },
  outpaintRatioId: operation === 'outpaint' ? '16:9' : undefined,
  promptSource: 'current',
  ...patch,
});

export const createLabWorkspaceSession = (
  basePrompt: string,
  subjectPrompt: string,
  negativePrompt: string,
  params: NAIParams,
  activeModules: Record<string, boolean>,
): LabWorkspaceSession => {
  const initialPrompt = [basePrompt, subjectPrompt].filter(Boolean).join(', ') || '';
  return {
    version: 1,
    activeMode: 'text-to-image',
    textToImage: { basePrompt, subjectPrompt, negativePrompt, params: cloneParams(params), activeModules: { ...activeModules } },
    edits: {
      'image-to-image': createLabImageEditDraft('image-to-image', initialPrompt, negativePrompt, params),
      inpaint: createLabImageEditDraft('inpaint', initialPrompt, negativePrompt, params),
      outpaint: createLabImageEditDraft('outpaint', initialPrompt, negativePrompt, params),
    },
    updatedAt: Date.now(),
  };
};

const isEditDraft = (value: unknown): value is LabImageEditDraft => {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<LabImageEditDraft>;
  return typeof draft.prompt === 'string' && typeof draft.negativePrompt === 'string' && Boolean(draft.params) && typeof draft.strength === 'number';
};

/** 草稿只记各模式选定的历史编号，不把历史正文、原图或密钥带入记忆。 */
function normalizeOrigins(value?: LabTrajectoryOrigins) {
  if (!value || typeof value !== 'object') return;
  const origins: LabTrajectoryOrigins = {};
  for (const mode of ['text-to-image', 'image-to-image', 'inpaint', 'outpaint'] as const) {
    const id = value[mode];
    if (id === null || validTrajectoryId(id)) origins[mode] = id;
  }
  return Object.keys(origins).length ? origins : undefined;
}

const normalizeSession = (value: unknown, fallback: LabWorkspaceSession): LabWorkspaceSession => {
  if (!value || typeof value !== 'object') return fallback;
  const source = value as Partial<LabWorkspaceSession>;
  return {
    ...fallback,
    ...source,
    trajectoryOrigins: normalizeOrigins(source.trajectoryOrigins),
    activeMode: source.activeMode && ['text-to-image', 'image-to-image', 'inpaint', 'outpaint'].includes(source.activeMode) ? source.activeMode : fallback.activeMode,
    textToImage: {
      ...fallback.textToImage,
      ...(source.textToImage || {}),
      params: source.textToImage?.params ? cloneParams(source.textToImage.params) : fallback.textToImage.params,
      activeModules: { ...fallback.textToImage.activeModules, ...(source.textToImage?.activeModules || {}) },
      locks: normalizeWorkspaceLocks(source.textToImage?.locks ?? fallback.textToImage.locks),
    },
    edits: {
      ...fallback.edits,
      ...Object.fromEntries((Object.keys(fallback.edits) as ImageEditOperation[]).map(operation => [
        operation,
        isEditDraft(source.edits?.[operation])
        ? { ...fallback.edits[operation], ...source.edits[operation], minimumContextArea: normalizeMinimumContextArea(source.edits[operation]!.minimumContextArea), params: cloneParams(source.edits[operation]!.params),
            locks: normalizeWorkspaceLocks(source.edits[operation]!.locks ?? fallback.edits[operation].locks),
            imageToImageSizeMode: ['original', 'free', 'custom'].includes(source.edits[operation]!.imageToImageSizeMode || '') ? source.edits[operation]!.imageToImageSizeMode : 'original',
            // 旧草稿把补白后的画布存成底图，无法可靠反推原图；保留其底图／蒙版，清空过期扩展计划。
            expansion: operation === 'outpaint' && source.edits[operation]!.baseImageRef && !source.edits[operation]!.appliedExpansion
              ? { ...emptyExpansion } : { ...emptyExpansion, ...(source.edits[operation]!.expansion || {}) },
            outpaintRatioId: source.edits[operation]!.outpaintRatioId || (source.edits[operation]!.baseImageRef ? 'custom' : '16:9'),
          }
          : fallback.edits[operation],
      ])),
    },
    updatedAt: typeof source.updatedAt === 'number' ? source.updatedAt : Date.now(),
  };
};

export const loadLabWorkspaceSession = (key: string, fallback: LabWorkspaceSession, rememberGenerationSettings = true, generationMemory = DEFAULT_GENERATION_MEMORY_PREFERENCES): LabWorkspaceSession => {
  if (typeof window === 'undefined') return fallback;
  for (const storage of rememberGenerationSettings ? ['sessionStorage', 'localStorage'] as const : ['sessionStorage'] as const) {
    try {
      const raw = window[storage].getItem(`${SESSION_PREFIX}${key}`);
      if (raw) {
        const value = JSON.parse(raw);
        if (!value || typeof value !== 'object' || (!value.textToImage && !value.edits)) continue;
        return storage === 'localStorage' ? restoreLabWorkspaceMemory(value, fallback, generationMemory) : normalizeSession(value, fallback);
      }
    } catch {
      // 损坏或不可用的会话存储仍可回退到文字／参数记忆。
    }
  }
  return fallback;
};

/** 重启只记住创作配置，不恢复旧图片及其关联几何；更新临时草稿沿用同一边界。 */
export const getLabWorkspaceSettings = (session: LabWorkspaceSession): LabWorkspaceSession => ({
  ...session,
  edits: Object.fromEntries(Object.entries(session.edits).map(([operation, draft]) => [operation, {
    ...draft,
    baseImageRef: undefined,
    baseImageSource: undefined,
    parentHistoryId: undefined,
    maskRef: undefined,
    resultImageRef: undefined,
    focusedRect: undefined,
    appliedExpansion: undefined,
    expansion: { ...emptyExpansion },
    promptSource: draft.promptSource === 'history' ? 'current' : draft.promptSource,
  }])) as LabWorkspaceSession['edits'],
});

/** 只写勾选的字段；角色 id／顺序用于词与参数配对，未选择的文本不进入持久副本。 */
export const serializeLabWorkspaceMemory = (session: LabWorkspaceSession, memory: GenerationMemoryPreferences = DEFAULT_GENERATION_MEMORY_PREFERENCES): string => {
  const selectParams = (params: Partial<NAIParams> = {}) => {
    const { characters, _promptSections, ...settings } = stripTransientHistoryParams(params) || {};
    return {
      ...(memory.parameters ? settings : {}),
      ...(memory.globalPrompt ? { _promptSections: {
        ...normalizePromptSections(_promptSections),
        sectionNegatives: memory.negativePrompt ? _promptSections?.sectionNegatives : undefined,
      } } : {}),
      ...((memory.parameters || memory.characterPrompt || memory.characterNegativePrompt) && Array.isArray(characters) ? {
        characters: characters.map(character => {
          const { id, name, autoNamed, locked, prompt, negativePrompt, sections, sectionMeta, sectionNegatives, ...position } = character;
          return {
            id,
            ...(locked === true ? { locked: true } : {}),
            ...(memory.parameters ? position : {}),
            ...(memory.characterPrompt ? { name, autoNamed, prompt, sections, sectionMeta } : {}),
            ...(memory.characterNegativePrompt ? memory.characterPrompt ? { negativePrompt, sectionNegatives }
              : { negativePrompt: compileCharacterContent(character).negativePrompt } : {}),
          };
        }),
      } : {}),
    };
  };
  const clean = getLabWorkspaceSettings(session);
  const textLocks = normalizeWorkspaceLocks(clean.textToImage.locks);
  return JSON.stringify({
    version: clean.version,
    updatedAt: clean.updatedAt,
    ...(Object.values(memory).some(Boolean) ? { trajectoryOrigins: normalizeOrigins(clean.trajectoryOrigins) } : {}),
    ...(memory.parameters ? { activeMode: clean.activeMode } : {}),
    textToImage: {
      ...(memory.globalPrompt ? { basePrompt: clean.textToImage.basePrompt, subjectPrompt: clean.textToImage.subjectPrompt, activeModules: clean.textToImage.activeModules } : {}),
      ...(memory.negativePrompt ? { negativePrompt: memory.globalPrompt ? clean.textToImage.negativePrompt
        : getEditableGlobalNegative(clean.textToImage.negativePrompt, clean.textToImage.params._promptSections) } : {}),
      ...(textLocks ? { locks: textLocks } : {}),
      params: selectParams(clean.textToImage.params),
    },
    edits: Object.fromEntries(Object.entries(clean.edits).map(([operation, draft]) => {
      const { prompt, negativePrompt, params, promptSource, locks, ...settings } = draft;
      const editLocks = normalizeWorkspaceLocks(locks);
      return [operation, {
        ...(memory.parameters ? settings : {}),
        ...(memory.globalPrompt ? { prompt, promptSource } : {}),
        ...(memory.negativePrompt ? { negativePrompt: memory.globalPrompt ? negativePrompt
          : getEditableGlobalNegative(negativePrompt, params._promptSections) } : {}),
        ...(editLocks ? { locks: editLocks } : {}),
        params: selectParams(params),
      }];
    })),
  });
};

const restoreLabWorkspaceMemory = (value: unknown, fallback: LabWorkspaceSession, memory: GenerationMemoryPreferences): LabWorkspaceSession => {
  const source = value as Partial<LabWorkspaceSession>;
  const restoreParams = (stored: NAIParams | undefined, defaults: NAIParams): NAIParams => {
    const restored = normalizeParams({ ...(memory.parameters ? { ...defaults, ...stored } : defaults),
      _promptSections: {
        ...(memory.globalPrompt ? stored?._promptSections ?? defaults._promptSections : defaults._promptSections),
        sectionNegatives: memory.negativePrompt ? stored?._promptSections?.sectionNegatives ?? defaults._promptSections?.sectionNegatives : defaults._promptSections?.sectionNegatives,
      } });
    if (Array.isArray(stored?.characters) && (memory.parameters || memory.characterPrompt || memory.characterNegativePrompt)) {
      restored.characters = stored.characters.map(character => {
        const original = defaults.characters?.find(item => item.id === character.id);
        return {
          id: character.id,
          ...(character.locked === true ? { locked: true } : {}),
          ...(memory.characterPrompt && character.name !== undefined ? { name: character.name } : original?.name !== undefined ? { name: original.name } : {}),
          ...(memory.characterPrompt && character.autoNamed !== undefined ? { autoNamed: character.autoNamed } : original?.autoNamed !== undefined ? { autoNamed: original.autoNamed } : {}),
          x: memory.parameters ? character.x ?? original?.x ?? 0.5 : original?.x ?? 0.5,
          y: memory.parameters ? character.y ?? original?.y ?? 0.5 : original?.y ?? 0.5,
          enabled: memory.parameters && (character.x !== undefined || character.y !== undefined) ? character.enabled : original?.enabled,
          prompt: memory.characterPrompt ? character.prompt ?? original?.prompt ?? '' : original?.prompt ?? '',
          negativePrompt: memory.characterNegativePrompt ? (memory.characterPrompt ? character.negativePrompt
            : compileCharacterContent(character).negativePrompt) ?? original?.negativePrompt : original?.negativePrompt,
          sections: memory.characterPrompt ? character.sections ?? original?.sections : original?.sections,
          sectionMeta: memory.characterPrompt ? character.sectionMeta ?? original?.sectionMeta : original?.sectionMeta,
          sectionNegatives: memory.characterNegativePrompt && memory.characterPrompt ? character.sectionNegatives ?? original?.sectionNegatives : original?.sectionNegatives,
        };
      });
    }
    return normalizeParams(restored);
  };
  return getLabWorkspaceSettings(normalizeSession({
    version: 1,
    updatedAt: source.updatedAt,
    trajectoryOrigins: Object.values(memory).some(Boolean) ? normalizeOrigins(source.trajectoryOrigins) : undefined,
    activeMode: memory.parameters ? source.activeMode ?? fallback.activeMode : fallback.activeMode,
    textToImage: {
      ...fallback.textToImage,
      ...(memory.globalPrompt ? { basePrompt: source.textToImage?.basePrompt ?? fallback.textToImage.basePrompt,
        subjectPrompt: source.textToImage?.subjectPrompt ?? fallback.textToImage.subjectPrompt,
        activeModules: source.textToImage?.activeModules ?? fallback.textToImage.activeModules } : {}),
      negativePrompt: memory.negativePrompt ? (memory.globalPrompt ? source.textToImage?.negativePrompt
        : getEditableGlobalNegative(source.textToImage?.negativePrompt ?? fallback.textToImage.negativePrompt, source.textToImage?.params?._promptSections)) ?? fallback.textToImage.negativePrompt : fallback.textToImage.negativePrompt,
      locks: normalizeWorkspaceLocks(source.textToImage?.locks ?? fallback.textToImage.locks),
      params: restoreParams(source.textToImage?.params, fallback.textToImage.params),
    },
    edits: Object.fromEntries(Object.entries(fallback.edits).map(([operation, original]) => {
      const draft = source.edits?.[operation as ImageEditOperation];
      return [operation, {
        ...original,
        ...(memory.parameters ? draft : {}),
        prompt: memory.globalPrompt ? draft?.prompt ?? original.prompt : original.prompt,
        promptSource: memory.globalPrompt ? draft?.promptSource ?? original.promptSource : original.promptSource,
        negativePrompt: memory.negativePrompt ? (memory.globalPrompt ? draft?.negativePrompt
          : getEditableGlobalNegative(draft?.negativePrompt ?? original.negativePrompt, draft?.params?._promptSections)) ?? original.negativePrompt : original.negativePrompt,
        locks: normalizeWorkspaceLocks(draft?.locks ?? original.locks),
        params: restoreParams(draft?.params, original.params),
      }];
    })),
  }, fallback));
};

/** 自由实验室复开只恢复文字与参数；预设工作台的本次会话仍完整恢复。 */
export const openLabWorkspaceSession = (key: string, fallback: LabWorkspaceSession, rememberGenerationSettings = true, generationMemory = DEFAULT_GENERATION_MEMORY_PREFERENCES): LabWorkspaceSession => {
  const session = loadLabWorkspaceSession(key, fallback, rememberGenerationSettings, generationMemory);
  return key === 'playground' ? getLabWorkspaceSettings(session) : session;
};

export const saveLabWorkspaceSession = (key: string, session: LabWorkspaceSession, rememberGenerationSettings = true, generationMemory = DEFAULT_GENERATION_MEMORY_PREFERENCES): boolean => {
  if (typeof window === 'undefined') return true;
  const saved = { ...session, updatedAt: Date.now() };
  try {
    window.sessionStorage.setItem(`${SESSION_PREFIX}${key}`, JSON.stringify(saved));
  } catch {
    // 会话存储空间不足时不阻断当前生成流程。
  }
  if (!rememberGenerationSettings) return true;
  try {
    window.localStorage.setItem(`${SESSION_PREFIX}${key}`, serializeLabWorkspaceMemory(saved, generationMemory));
    return true;
  } catch {
    // 跨重启记忆不可用时保留本次会话与当前生成。
    return false;
  }
};

/** 删除指定工作区的会话草稿（「放弃未保存更改」路径使用，重进时从数据库原值重新开始）。 */
export const deleteLabWorkspaceSession = (key: string) => {
  if (typeof window === 'undefined') return;
  for (const storage of ['sessionStorage', 'localStorage'] as const) {
    try {
      window[storage].removeItem(`${SESSION_PREFIX}${key}`);
    } catch {
      // 一处存储不可用不阻止另一份草稿清除。
    }
  }
};

/**
 * 「放弃未保存的更改」是一次性语义：导航守卫确认放弃后标记，编辑器卸载时消费一次。
 * 仅跳过本次卸载副作用（自动补封面等），不影响之后正常的进出。
 */
const discardedEditorSessions = new Set<string>();
export const markEditorSessionDiscarded = (chainId: string) => {
  discardedEditorSessions.add(chainId);
};
export const consumeEditorSessionDiscarded = (chainId: string): boolean => {
  const discarded = discardedEditorSessions.has(chainId);
  if (discarded) discardedEditorSessions.delete(chainId);
  return discarded;
};

const openAssetDb = async (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const request = indexedDB.open(ASSET_DB_NAME, ASSET_DB_VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(ASSET_STORE_NAME)) db.createObjectStore(ASSET_STORE_NAME, { keyPath: 'id' });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error('无法打开图片编辑资产存储'));
});

/**
 * 同一资产 id 的写入/删除按发起顺序串行执行。
 * 蒙版自动保存与「换底图/重置模式」的删除使用确定性同键（getLabWorkspaceAssetId），
 * 异步并发下删除可能落在后写入之后、误删新资产；按 id 排队从结构上消除该竞态。
 */
const assetOperationQueues = new Map<string, Promise<unknown>>();
const enqueueAssetOperation = <T>(id: string, operation: () => Promise<T>): Promise<T> => {
  const previous = assetOperationQueues.get(id) || Promise.resolve();
  const next = previous.catch(() => undefined).then(operation);
  assetOperationQueues.set(id, next.finally(() => {
    if (assetOperationQueues.get(id) === next) assetOperationQueues.delete(id);
  }));
  return next;
};

export const saveLabWorkspaceAsset = async (blob: Blob, id: string = createUuid()): Promise<string> => {
  await enqueueAssetOperation(id, async () => {
    const db = await openAssetDb();
    await new Promise<void>((resolve, reject) => {
      const request = db.transaction(ASSET_STORE_NAME, 'readwrite').objectStore(ASSET_STORE_NAME).put({ id, blob, mimeType: blob.type, updatedAt: Date.now() });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error || new Error('保存图片编辑资产失败'));
    });
    db.close();
  });
  return id;
};

export const getLabWorkspaceAssetId = (sessionKey: string, operation: ImageEditOperation, role: 'base' | 'mask' | 'result') =>
  `lab:${encodeURIComponent(sessionKey)}:${operation}:${role}`;

export const deleteLabWorkspaceAsset = async (id: string | undefined) => {
  if (!id) return;
  await enqueueAssetOperation(id, async () => {
    const db = await openAssetDb();
    await new Promise<void>((resolve, reject) => {
      const request = db.transaction(ASSET_STORE_NAME, 'readwrite').objectStore(ASSET_STORE_NAME).delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error || new Error('删除图片编辑资产失败'));
    });
    db.close();
  });
};

export const readLabWorkspaceAsset = async (id: string): Promise<Blob | null> => {
  const db = await openAssetDb();
  const value = await new Promise<{ blob?: Blob } | undefined>((resolve, reject) => {
    const request = db.transaction(ASSET_STORE_NAME, 'readonly').objectStore(ASSET_STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('读取图片编辑资产失败'));
  });
  db.close();
  return value?.blob || null;
};

export const blobToDataUrl = async (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || ''));
  reader.onerror = () => reject(reader.error || new Error('读取图片编辑资产失败'));
  reader.readAsDataURL(blob);
});

export const dataUrlToWorkspaceAsset = async (dataUrl: string, id?: string) => {
  const response = await fetch(dataUrl);
  if (!response.ok) throw new Error('读取图片编辑资产失败');
  return saveLabWorkspaceAsset(await response.blob(), id);
};

const collectReferencedAssetIds = () => {
  const referenced = new Set<string>();
  if (typeof window === 'undefined') return referenced;
  for (const storage of [sessionStorage, localStorage]) {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key?.startsWith(SESSION_PREFIX)) continue;
      try {
        const value = JSON.parse(storage.getItem(key) || 'null') as any;
        const edits = value?.edits && typeof value.edits === 'object' ? Object.values(value.edits) as Array<Record<string, unknown>> : [];
        for (const edit of edits) {
          if (typeof edit?.baseImageRef === 'string') referenced.add(edit.baseImageRef);
          if (typeof edit?.maskRef === 'string') referenced.add(edit.maskRef);
          // 编辑结果同样是会话引用的资产，漏收会被当作孤儿误删
          if (typeof edit?.resultImageRef === 'string') referenced.add(edit.resultImageRef);
        }
      } catch {
        // 损坏的会话由正常的工作区恢复逻辑处理，这里不阻断清理。
      }
    }
  }
  return referenced;
};

/** 启动时清理不再被任何实验室会话引用的旧 Blob。 */
export const cleanupLabWorkspaceAssets = async (additionalReferencedIds: string[] = []) => {
  const referenced = collectReferencedAssetIds();
  additionalReferencedIds.filter(Boolean).forEach(id => referenced.add(id));
  const db = await openAssetDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(ASSET_STORE_NAME, 'readwrite');
    const store = transaction.objectStore(ASSET_STORE_NAME);
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const value = cursor.value as { id?: string };
      if (value.id && !referenced.has(value.id)) cursor.delete();
      cursor.continue();
    };
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('清理图片编辑资产失败'));
    request.onerror = () => reject(request.error || new Error('扫描图片编辑资产失败'));
  });
  db.close();
};

export const getLabWorkspaceSessionKey = (chainId: string) => chainId || 'playground';

export type { GenerationMode };

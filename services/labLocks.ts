import { CharacterParams, LabImageEditDraft, LabSectionLockKey, LabSectionLocks, NAIParams, PromptModule } from '../types';
import { createUuid } from './id';
import { normalizeParams, normalizePromptSections, stripTransientHistoryParams } from './labWorkspace';
import { getEditableGlobalNegative } from './promptUtils';

export interface PreservedLockSummary {
  positive?: boolean;
  negative?: boolean;
  references?: boolean;
  params?: boolean;
  lockedCharacterCount?: number;
}

export const LAB_SECTION_LOCK_KEYS: readonly LabSectionLockKey[] = ['positive', 'negative', 'references', 'params'];

const GENERATION_PARAM_KEYS = [
  'model',
  'width',
  'height',
  'steps',
  'scale',
  'sampler',
  'noiseSchedule',
  'seed',
  'qualityPresetId',
  'ucPresetId',
  'qualityToggle',
  'ucPreset',
  'variety',
  'cfgRescale',
  'transparent',
  'transparentWeight',
  'alphaMode',
] as const;

export const normalizeLabSectionLocks = (locks?: Partial<LabSectionLocks> | null): LabSectionLocks => {
  if (!locks || typeof locks !== 'object') return {};
  const next: LabSectionLocks = {};
  if (locks.positive === true) next.positive = true;
  if (locks.negative === true) next.negative = true;
  if (locks.references === true) next.references = true;
  if (locks.params === true) next.params = true;
  return next;
};

export const countLockedCharacters = (characters?: CharacterParams[] | null): number =>
  Array.isArray(characters) ? characters.filter(character => character.locked === true).length : 0;

export const hasAnyLabLock = (locks?: LabSectionLocks | null, characters?: CharacterParams[] | null): boolean =>
  Boolean(locks?.positive || locks?.negative || locks?.references || locks?.params || countLockedCharacters(characters) > 0);

export const hasPreservedLocks = (preserved?: PreservedLockSummary | null): boolean =>
  Boolean(preserved && (preserved.positive || preserved.negative || preserved.references || preserved.params || (preserved.lockedCharacterCount || 0) > 0));

export const describePreservedLocks = (preserved?: PreservedLockSummary | null): string => {
  if (!preserved) return '';
  const labels: string[] = [];
  if (preserved.positive) labels.push('全局正面');
  if (preserved.negative) labels.push('全局负面');
  if ((preserved.lockedCharacterCount || 0) > 0) labels.push(`${preserved.lockedCharacterCount} 个角色`);
  if (preserved.references) labels.push('参考');
  if (preserved.params) labels.push('生成参数');
  return labels.join('、');
};

export const formatLockedNoticeSuffix = (preserved?: PreservedLockSummary | null): string => {
  const summary = describePreservedLocks(preserved);
  return summary ? `（已保留锁定项：${summary}）` : '';
};

/**
 * 合并角色列表：所有已上锁的角色原位保留，未上锁位置用新角色替换；
 * 若新角色多于原未锁槽位，则按模型上限顺延追加到尾部。
 */
export const mergeCharactersWithLocks = (
  current: CharacterParams[] | undefined,
  incoming: CharacterParams[] | undefined,
  options: { maxCharacters?: number; mode?: 'import' | 'reset'; dropIncomingWhenLockedOnReset?: boolean } = {},
): { characters: CharacterParams[]; lockedPreservedCount: number } => {
  const existing = Array.isArray(current) ? current : [];
  const nextPool = Array.isArray(incoming)
    ? incoming.map(character => {
        const cloned: CharacterParams = { ...character };
        delete cloned.locked;
        return cloned;
      })
    : [];
  const lockedCount = countLockedCharacters(existing);
  if (lockedCount === 0) {
    const capped = typeof options.maxCharacters === 'number' ? nextPool.slice(0, Math.max(0, options.maxCharacters)) : nextPool;
    return { characters: capped, lockedPreservedCount: 0 };
  }

  // 自由实验室重置时若有锁定角色，不再塞进额外的默认空白角色。
  const effectiveIncoming = options.mode === 'reset' && options.dropIncomingWhenLockedOnReset ? [] : nextPool;
  const usedIds = new Set(existing.filter(character => character.locked === true).map(character => character.id));
  const ensureUniqueId = (character: CharacterParams): CharacterParams => {
    if (!usedIds.has(character.id)) {
      usedIds.add(character.id);
      return character;
    }
    const id = createUuid();
    usedIds.add(id);
    return { ...character, id };
  };

  const maxAllowedIncoming = typeof options.maxCharacters === 'number'
    ? Math.max(0, options.maxCharacters - lockedCount)
    : effectiveIncoming.length;
  const queued = effectiveIncoming.slice(0, maxAllowedIncoming).map(ensureUniqueId);
  let cursor = 0;

  const merged: CharacterParams[] = [];
  for (const character of existing) {
    if (character.locked === true) {
      merged.push({ ...character });
    } else if (cursor < queued.length) {
      merged.push(queued[cursor]);
      cursor += 1;
    }
  }
  while (cursor < queued.length) {
    merged.push(queued[cursor]);
    cursor += 1;
  }

  return { characters: merged, lockedPreservedCount: lockedCount };
};

export interface MergeParamsLockOptions {
  maxCharacters?: number;
  mode?: 'import' | 'reset';
  dropIncomingCharactersWhenLockedOnReset?: boolean;
  replacePositive?: boolean;
  replaceNegative?: boolean;
  replaceReferences?: boolean;
  replaceParams?: boolean;
  replaceCharacters?: boolean;
}

export const mergeParamsWithLocks = (
  current: NAIParams,
  incoming: NAIParams,
  locks?: LabSectionLocks | null,
  options: MergeParamsLockOptions = {},
): { params: NAIParams; preserved: PreservedLockSummary } => {
  const safeLocks = normalizeLabSectionLocks(locks);
  const {
    maxCharacters,
    mode = 'import',
    dropIncomingCharactersWhenLockedOnReset = false,
    replacePositive = true,
    replaceNegative = true,
    replaceReferences = true,
    replaceParams = true,
    replaceCharacters = true,
  } = options;

  const baseCurrent = normalizeParams(current);
  const baseIncoming = normalizeParams(incoming);
  const next: NAIParams = { ...stripTransientHistoryParams(baseCurrent) };
  const preserved: PreservedLockSummary = {};

  // 1. 生成参数（模型、尺寸、步数、CFG、采样器、Seed、透明背景、质量/UC 预设等）
  if (replaceParams) {
    if (safeLocks.params) {
      preserved.params = true;
    } else {
      for (const key of GENERATION_PARAM_KEYS) {
        (next as unknown as Record<string, unknown>)[key] = (baseIncoming as unknown as Record<string, unknown>)[key];
      }
    }
  }

  // 2. 参考（精准参考 + 氛围参考）
  if (replaceReferences) {
    if (safeLocks.references) {
      preserved.references = true;
    } else {
      next.vibes = baseIncoming.vibes;
      next.characterReferences = baseIncoming.characterReferences;
    }
  }

  // 3. 角色（逐角色独立锁）与手动定位开关
  if (replaceCharacters) {
    const mergedRoles = mergeCharactersWithLocks(baseCurrent.characters, baseIncoming.characters, {
      maxCharacters,
      mode,
      dropIncomingWhenLockedOnReset: dropIncomingCharactersWhenLockedOnReset,
    });
    next.characters = mergedRoles.characters;
    if (mergedRoles.lockedPreservedCount > 0) {
      preserved.lockedCharacterCount = mergedRoles.lockedPreservedCount;
      const allLocked = mergedRoles.characters.length > 0 && mergedRoles.characters.every(character => character.locked === true);
      next.useCoords = baseCurrent.useCoords === true || (mode === 'reset' && allLocked)
        ? baseCurrent.useCoords
        : baseIncoming.useCoords;
    } else {
      next.useCoords = baseIncoming.useCoords;
    }
  }

  // 4. 分栏与布局（跟随全局正面与全局负面锁）
  if (replacePositive) {
    if (safeLocks.positive) {
      preserved.positive = true;
    } else {
      next._promptSections = baseIncoming._promptSections;
      next._labSectionLayout = baseIncoming._labSectionLayout;
    }
  }

  if (replaceNegative) {
    if (safeLocks.negative) {
      preserved.negative = true;
      if (next._promptSections && baseCurrent._promptSections?.sectionNegatives) {
        next._promptSections = normalizePromptSections({
          ...next._promptSections,
          sectionNegatives: baseCurrent._promptSections.sectionNegatives,
        });
      }
    } else if (next._promptSections && !replacePositive) {
      next._promptSections = normalizePromptSections({
        ...next._promptSections,
        sectionNegatives: baseIncoming._promptSections?.sectionNegatives,
      });
    } else if (next._promptSections && safeLocks.positive) {
      // 正面锁住但负面允许更新：清除旧的栏位负面，让新全局负面生效。
      next._promptSections = normalizePromptSections({
        ...next._promptSections,
        sectionNegatives: baseIncoming._promptSections?.sectionNegatives,
      });
    }
  }

  return { params: normalizeParams(next), preserved };
};

export interface TextToImageDraftState {
  basePrompt: string;
  subjectPrompt: string;
  negativePrompt: string;
  modules: PromptModule[];
  activeModules: Record<string, boolean>;
  params: NAIParams;
}

export const mergeTextToImageWithLocks = (
  current: TextToImageDraftState,
  incoming: TextToImageDraftState,
  locks?: LabSectionLocks | null,
  options: MergeParamsLockOptions = {},
): { next: TextToImageDraftState; preserved: PreservedLockSummary; changed: boolean } => {
  const safeLocks = normalizeLabSectionLocks(locks);
  const {
    replacePositive = true,
    replaceNegative = true,
    replaceReferences = true,
    replaceParams = true,
    replaceCharacters = true,
  } = options;

  const { params, preserved } = mergeParamsWithLocks(current.params, incoming.params, safeLocks, options);

  const positiveReplaced = replacePositive && !safeLocks.positive;
  const negativeReplaced = replaceNegative && !safeLocks.negative;

  const basePrompt = positiveReplaced ? incoming.basePrompt : current.basePrompt;
  const subjectPrompt = positiveReplaced ? incoming.subjectPrompt : current.subjectPrompt;
  const modules = positiveReplaced ? incoming.modules : current.modules;
  const activeModules = positiveReplaced ? incoming.activeModules : current.activeModules;

  // 若负面被锁定且正面替换为无分栏文本，把旧分栏里的内容负面折进全局负面，避免锁定负面丢失。
  const lockedNegativeText = !params._promptSections && current.params._promptSections?.sectionNegatives
    ? getEditableGlobalNegative(current.negativePrompt, current.params._promptSections)
    : current.negativePrompt;
  const negativePrompt = negativeReplaced ? incoming.negativePrompt : lockedNegativeText;

  const changed = Boolean(
    positiveReplaced
    || negativeReplaced
    || (replaceReferences && !safeLocks.references)
    || (replaceParams && !safeLocks.params)
    || (replaceCharacters && (
      countLockedCharacters(current.params.characters) < (current.params.characters?.length || 0)
      || (incoming.params.characters?.length || 0) > 0
      || (options.mode === 'reset' && countLockedCharacters(current.params.characters) === 0)
    )),
  );

  return {
    next: { basePrompt, subjectPrompt, negativePrompt, modules, activeModules, params },
    preserved,
    changed,
  };
};

export const mergeImageEditDraftWithLocks = (
  current: LabImageEditDraft,
  incoming: Partial<LabImageEditDraft>,
  locks?: LabSectionLocks | null,
  options: MergeParamsLockOptions = {},
): { next: LabImageEditDraft; preserved: PreservedLockSummary; changed: boolean } => {
  const safeLocks = normalizeLabSectionLocks(locks ?? current.locks);
  const {
    replacePositive = incoming.prompt !== undefined,
    replaceNegative = incoming.negativePrompt !== undefined,
    replaceReferences = incoming.params !== undefined,
    replaceParams = incoming.params !== undefined || incoming.strength !== undefined || incoming.noise !== undefined || incoming.focused !== undefined || incoming.minimumContextArea !== undefined || incoming.imageToImageSizeMode !== undefined,
    replaceCharacters = incoming.params !== undefined,
  } = options;

  const incomingParams = incoming.params ?? current.params;
  const { params, preserved } = mergeParamsWithLocks(current.params, incomingParams, safeLocks, {
    ...options,
    replacePositive: false,
    replaceNegative: false,
    replaceReferences,
    replaceParams,
    replaceCharacters,
  });

  if (replacePositive && safeLocks.positive) preserved.positive = true;
  if (replaceNegative && safeLocks.negative) preserved.negative = true;

  const positiveReplaced = replacePositive && !safeLocks.positive;
  const negativeReplaced = replaceNegative && !safeLocks.negative;
  const paramsReplaced = replaceParams && !safeLocks.params;

  const next: LabImageEditDraft = {
    ...current,
    ...incoming,
    prompt: positiveReplaced ? (incoming.prompt ?? current.prompt) : current.prompt,
    promptSource: positiveReplaced ? (incoming.promptSource ?? current.promptSource) : current.promptSource,
    negativePrompt: negativeReplaced ? (incoming.negativePrompt ?? current.negativePrompt) : current.negativePrompt,
    strength: paramsReplaced ? (incoming.strength ?? current.strength) : current.strength,
    noise: paramsReplaced ? (incoming.noise ?? current.noise) : current.noise,
    focused: paramsReplaced ? (incoming.focused ?? current.focused) : current.focused,
    minimumContextArea: paramsReplaced ? (incoming.minimumContextArea ?? current.minimumContextArea) : current.minimumContextArea,
    imageToImageSizeMode: paramsReplaced ? (incoming.imageToImageSizeMode ?? current.imageToImageSizeMode) : current.imageToImageSizeMode,
    params,
    locks: safeLocks,
  };

  const changed = Boolean(
    positiveReplaced
    || negativeReplaced
    || (replaceReferences && !safeLocks.references)
    || paramsReplaced
    || (replaceCharacters && (
      countLockedCharacters(current.params.characters) < (current.params.characters?.length || 0)
      || (incomingParams.characters?.length || 0) > 0
      || (options.mode === 'reset' && countLockedCharacters(current.params.characters) === 0)
    )),
  );

  return { next, preserved, changed };
};

export const areAllLabSectionsLocked = (locks?: LabSectionLocks | null, characters?: CharacterParams[] | null): boolean => {
  const safe = normalizeLabSectionLocks(locks);
  if (!safe.positive || !safe.negative || !safe.references || !safe.params) return false;
  const list = Array.isArray(characters) ? characters : [];
  return list.every(character => character.locked === true);
};

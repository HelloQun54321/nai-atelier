import type { NAIParams } from '../../types';
import { getRuntimeNaiModelInfo } from '../naiModels';
import { getCachedNaiRuntimeConfig, type NaiRuntimeConfig } from '../naiRuntime';
import type { ComicPageDraft } from './comicTypes';

export interface ComicReferenceCapabilities {
  /** 当前模型是否支持常规文生图中的精准参考。 */
  precise: boolean;
  /** 当前模型是否支持局部重绘／扩图中的精准参考。 */
  preciseInpainting: boolean;
  /** 当前模型是否开放氛围参考（V5 系列目前未开放）。 */
  vibe: boolean;
}

/** 按当前漫画 V5 模型与运行时能力判断可用参考类型；氛围参考作为预留分支保留。 */
export const resolveComicReferenceCapabilities = (
  model: string | undefined,
  runtime?: NaiRuntimeConfig | null,
): ComicReferenceCapabilities => {
  const info = getRuntimeNaiModelInfo(model, runtime || getCachedNaiRuntimeConfig() || undefined);
  return {
    precise: info.supportsCharacterReferences,
    preciseInpainting: info.supportsCharacterReferenceInpainting,
    vibe: info.supportsVibes,
  };
};

/** 将页面已选参考编译为请求参数；V5 氛围参考未开放且局部重绘不支持精准参考时自动跳过。 */
export const resolveComicGenerationReferences = (
  page: Pick<ComicPageDraft, 'v5Model' | 'characterReferences' | 'vibes'>,
  options: { inpainting?: boolean; runtime?: NaiRuntimeConfig | null } = {},
): Pick<NAIParams, 'characterReferences' | 'vibes'> => {
  const capabilities = resolveComicReferenceCapabilities(page.v5Model, options.runtime);
  const references: Pick<NAIParams, 'characterReferences' | 'vibes'> = {};
  const preciseAllowed = options.inpainting ? capabilities.preciseInpainting : capabilities.precise;
  if (preciseAllowed && page.characterReferences?.enabled && page.characterReferences.slots.length > 0) {
    references.characterReferences = page.characterReferences;
  }
  if (!options.inpainting && capabilities.vibe && page.vibes?.enabled && page.vibes.slots.length > 0) {
    references.vibes = page.vibes;
  }
  return references;
};

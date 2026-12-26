import type { NAIParams } from '../../types';
import { getRuntimeNaiModelInfo } from '../naiModels';
import { getCachedNaiRuntimeConfig, type NaiRuntimeConfig } from '../naiRuntime';
import type { ComicPageDraft } from './comicTypes';

export interface ComicReferenceCapabilities {
  /** 当前模型是否支持常规文生图中的精准参考。 */
  precise: boolean;
}

export const resolveComicReferenceCapabilities = (
  model: string | undefined,
  runtime?: NaiRuntimeConfig | null,
): ComicReferenceCapabilities => {
  const info = getRuntimeNaiModelInfo(model, runtime || getCachedNaiRuntimeConfig() || undefined);
  return {
    precise: info.supportsCharacterReferences,
  };
};

/** 保留暂时关闭的画风选择，不改写原配方。 */
export const filterComicStyleReferences = (
  refs: NAIParams['characterReferences'],
): NAIParams['characterReferences'] => {
  if (!refs) return undefined;
  const slots = refs.slots?.filter(slot => slot?.type === 'style');
  return slots?.length ? { ...refs, slots } : undefined;
};

/** 漫画只在自由排版时开放全局画风，旧草稿和运行时能力变化均不能绕过限制。 */
export const resolveComicGenerationReferences = (
  page: Pick<ComicPageDraft, 'v5Model' | 'characterReferences' | 'aiPage'>,
  options: { inpainting?: boolean; runtime?: NaiRuntimeConfig | null } = {},
): Pick<NAIParams, 'characterReferences'> | undefined => {
  if (options.inpainting || page.aiPage?.layoutLockMode !== 'txt2img') return undefined;
  const refs = page.characterReferences;
  if (!refs?.enabled || !resolveComicReferenceCapabilities(page.v5Model, options.runtime).precise) {
    return undefined;
  }
  const characterReferences = filterComicStyleReferences(refs);
  return characterReferences ? { characterReferences } : undefined;
};

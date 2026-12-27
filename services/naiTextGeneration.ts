import type { ImageEditOperation, NAIParams } from '../types';
import type { GenerationJobDescriptor } from './generationJob';
import type { GenerationJobDescriptorInput } from './naiService';
import type { NaiRuntimeConfig } from './naiRuntime';
import { getActiveCharacters, withGenerationCharacters } from './characterPrompts';
import { stripTransientHistoryParams } from './labWorkspace';
import { applyNaiModelSettings, getNaiModelFixedSettings, getRuntimeNaiModelInfo } from './naiModels';
import { buildNaiGenerationPayload } from './naiPayload';
import { resolveTransparentWeight } from './transparentBackground.mjs';

export const validateGenerationCapabilities = (params: NAIParams, runtime: NaiRuntimeConfig, operation: 'text-to-image' | ImageEditOperation = 'text-to-image') => {
  const modelInfo = getRuntimeNaiModelInfo(params.model, runtime);
  const canSendVibes = operation === 'text-to-image' || operation === 'image-to-image';
  if (canSendVibes && params.vibes?.enabled && params.vibes.embedded) throw new Error('图片中的 Vibe 编码尚未完成导入，请在 Vibe 管理中重试');
  if (canSendVibes && params.vibes?.enabled && params.vibes.slots.length > 0 && !modelInfo.supportsVibes) {
    throw new Error(`NovelAI ${modelInfo.label} 暂不支持 Vibe Transfer，请先移除 Vibe 或切换模型`);
  }
  if (canSendVibes && params.vibes?.enabled && params.vibes.slots.length > 16) {
    throw new Error('一次最多使用 16 个 Vibe');
  }
  const canSendCharacterReferences = operation === 'inpaint' || operation === 'outpaint'
    ? modelInfo.supportsCharacterReferenceInpainting
    : modelInfo.supportsCharacterReferences;
  if (params.characterReferences?.enabled && params.characterReferences.slots.length > 0 && !canSendCharacterReferences) {
    const inpaintOnlyRestriction = (operation === 'inpaint' || operation === 'outpaint') && modelInfo.supportsCharacterReferences;
    throw new Error(inpaintOnlyRestriction
      ? `NovelAI ${modelInfo.label} 的局部重绘／扩图暂不支持精准参考，请先移除精准参考或切换模型`
      : `NovelAI ${modelInfo.label} 暂不支持精准参考，请先移除精准参考或切换模型`);
  }
  if (params.characterReferences?.enabled && params.characterReferences.slots.length > 16) {
    throw new Error('一次最多使用 16 个精准参考');
  }
  if (getActiveCharacters(params.characters).length > modelInfo.maxCharacters) {
    throw new Error(`NovelAI ${modelInfo.label} 最多支持 ${modelInfo.maxCharacters} 个角色提示词，请先停用或删除多余角色，或切换模型`);
  }
  return modelInfo;
};

/** 纯文生图编译。网页与助手使用同一份运行规则、角色分区、固定档位和历史参数。 */
export const buildTextGenerationDescriptor = (input: GenerationJobDescriptorInput, runtime: NaiRuntimeConfig): GenerationJobDescriptor => {
  let params = applyNaiModelSettings(input.params, runtime);
  if (params.transparent) params = { ...params, transparentWeight: resolveTransparentWeight(params.transparentWeight, input.prompt) };
  const stream = Boolean(input.stream);
  const { edit: _unusedHistoryEdit, ...historyBase } = input.history;

  const cleanParams = stripTransientHistoryParams(params);
  const draftParams: NAIParams = input.forceEmptySeed ? { ...cleanParams, seed: undefined } : cleanParams;
  const payload = buildNaiGenerationPayload(input.prompt, input.negative, draftParams, { runtime, stream });
  const modelInfo = validateGenerationCapabilities(draftParams, runtime);
  // 历史记录实际生效的负面词（固定档位模型请求时用空负面）与整图复现参数。
  const historyNegative = getNaiModelFixedSettings(draftParams.model, runtime) ? '' : input.negative;
  return {
    payload, stream, approvedCost: input.approvedCost,
    randomSeed: typeof payload.parameters.seed !== 'number',
    history: { ...historyBase, prompt: input.prompt, negativePrompt: historyNegative, params: withGenerationCharacters(draftParams, modelInfo.freeformCharacterPosition) },
  };
};

import { naiKeyVault } from './naiKeyVault';
import { applyForceFreeResolution, OPUS_FREE_PIXEL_LIMIT } from './aspectRatio';
import { getNaiRuntimeConfig } from './naiRuntime';
import { buildGenerationJobDescriptor } from './naiService';
import { beginGenerationSeries } from './generationSeries';
import { formatRollStyle, rollCandidateModuleId, rollGenerationParams, rollPrompt, rollSourceId, validateRollTemplate, type RollCandidate, type RollExperiment } from './styleRoll';

export const readRollApiKey = () => (sessionStorage.getItem('nai_api_key') || localStorage.getItem('nai_api_key') || '').trim();

/** 一轮有限配方一次提交，逐张保存与费用补充授权由既有后台任务负责。 */
export async function beginRollGeneration(experiment: RollExperiment, candidate: RollCandidate | RollCandidate[], key: string, approvedCost: number, stream: boolean, roundId?: string, forceEmptySeed = false, forceFreeResolution = false, keyId?: string) {
  validateRollTemplate(experiment.template);
  // 手动选用的密钥只对本页有效，不能因全局切换而换号，也不能使用已经移除的选项。
  const checkKey = async () => {
    const current = keyId ? (await naiKeyVault.list()).find(entry => entry.id === keyId)?.key.trim() : readRollApiKey();
    if (!key || current !== key) throw new Error('NovelAI Key 已变化，请重新发起生成');
  };
  await checkKey();
  const candidates = Array.isArray(candidate) ? candidate : [candidate];
  if (!candidates.length || candidates.length > 24) throw new Error('每轮可生成 1～24 张图片');
  const runtime = await getNaiRuntimeConfig();
  const effectiveParams = applyForceFreeResolution(rollGenerationParams(experiment.template), forceFreeResolution, runtime.freeMaxArea || OPUS_FREE_PIXEL_LIMIT);
  const descriptors = [];
  for (const item of candidates) {
    const prompt = rollPrompt(experiment.template, item.tags);
    const descriptor = await buildGenerationJobDescriptor({
      operation: 'text-to-image', prompt, negative: experiment.template.negativePrompt,
      params: effectiveParams, forceEmptySeed, stream, approvedCost, apiKey: key,
      history: { basePrompt: prompt, subjectPrompt: '',
        modules: [{ id: rollCandidateModuleId(item.id), name: 'Roll 串', content: formatRollStyle(item.tags), isActive: false }],
        sourceChainId: rollSourceId(experiment.id), sourceChainName: experiment.name, sourceChainType: 'style' },
    });
    descriptors.push(descriptor);
  }
  await checkKey();
  return beginGenerationSeries({ scope: rollSourceId(experiment.id), key, count: candidates.length, agent: false,
    // 可恢复：刷新/重开页面后找回本轮任务，仍可暂停、继续或取消；服务重启后页面提供「继续生成剩余」。
    resumable: true, ...(keyId ? { isolatedKey: true } : {}),
    meta: { experimentId: experiment.id, candidateIds: candidates.map(item => item.id), ...(roundId ? { roundId } : {}), ...(keyId ? { keyId } : {}) },
    descriptor: descriptors.length === 1 ? descriptors[0] : { ...descriptors[0], sequence: descriptors } });
}

import type { LocalGenItem } from '../types';
import { api } from './api';
import { localHistory } from './localHistory';
import { rollCandidateModuleId, rollSourceId, validateRollBlocklist, validateRollExperiment, validateRollExperimentSummary, validateRollPreset, type RollExperiment, type RollExperimentSummary, type RollPreset } from './styleRoll';

export async function loadRollPresets(): Promise<RollPreset[]> {
  const result = await api.get('/style-roll/presets', { cache: 'no-store' });
  if (!Array.isArray(result?.presets)) throw new Error('Roll 预设读取失败');
  for (const preset of result.presets) validateRollPreset(preset);
  return result.presets;
}

export async function saveRollPreset(preset: RollPreset): Promise<RollPreset> {
  validateRollPreset(preset);
  const result = await api.put('/style-roll/presets', preset);
  validateRollPreset(result?.preset);
  return result.preset;
}

export async function deleteRollPreset(preset: RollPreset): Promise<void> {
  validateRollPreset(preset);
  const result = await api.delete(`/style-roll/presets/${encodeURIComponent(preset.id)}?revision=${preset.revision}`);
  if (result?.deleted !== preset.id) throw new Error('Roll 预设删除回执无效');
}

/**
 * 记录列表只取摘要：一条记录可以攒到几十万字符，把全部候选与轮次搬到列表里会拖慢每次进入 Roll 页。
 * 完整内容在选中记录后由 `loadRollExperiment` 单独读取。
 */
export async function loadRollExperiments(): Promise<RollExperimentSummary[]> {
  const result = await api.get('/style-roll', { cache: 'no-store' });
  if (!Array.isArray(result.experiments)) throw new Error('Roll 串资料读取失败');
  for (const summary of result.experiments) validateRollExperimentSummary(summary);
  return result.experiments;
}

export async function loadRollExperiment(id: string): Promise<RollExperiment> {
  const result = await api.get(`/style-roll/${encodeURIComponent(id)}`, { cache: 'no-store' });
  validateRollExperiment(result?.experiment);
  return result.experiment;
}

export async function saveRollExperiment(experiment: RollExperiment): Promise<RollExperiment> {
  const result = await api.put('/style-roll', experiment);
  validateRollExperiment(result.experiment);
  return result.experiment;
}

/** 删除记录是彻底的：历史原图与已保存的风格串独立保存，删除后只保留它们。 */
export async function deleteRollExperiment(id: string, revision: number): Promise<void> {
  const result = await api.delete(`/style-roll/${encodeURIComponent(id)}?revision=${revision}`);
  if (result?.deleted !== id) throw new Error('Roll 记录删除回执无效');
}

import { publishWorkspaceSync, subscribeWorkspaceSync } from './workspaceSync';
export const ROLL_BLOCKLIST_CHANGED = 'nai-roll-blocklist-changed';
if (typeof window !== 'undefined') {
  subscribeWorkspaceSync('roll-blocklist', event => {
    const tags = Array.isArray(event.detail?.tags) ? event.detail.tags : undefined;
    window.dispatchEvent(new CustomEvent(ROLL_BLOCKLIST_CHANGED, { detail: tags }));
  });
}

export async function loadRollBlocklist(): Promise<string[]> {
  const result = await api.get('/style-roll/blocklist', { cache: 'no-store' });
  if (!Array.isArray(result.tags)) throw new Error('屏蔽画师列表读取失败');
  validateRollBlocklist(result.tags);
  return result.tags;
}

export async function saveRollBlocklist(tags: string[]): Promise<string[]> {
  validateRollBlocklist(tags);
  const result = await api.put('/style-roll/blocklist', { tags });
  if (!Array.isArray(result.tags)) throw new Error('屏蔽画师列表读取失败');
  validateRollBlocklist(result.tags);
  window.dispatchEvent(new CustomEvent(ROLL_BLOCKLIST_CHANGED, { detail: result.tags }));
  publishWorkspaceSync('roll-blocklist', { tags: result.tags });
  return result.tags;
}

export async function loadRollHistory(experimentId: string): Promise<LocalGenItem[]> {
  const order = await localHistory.getBrowseOrder({ source: rollSourceId(experimentId), sort: 'oldest' });
  const result: LocalGenItem[] = [];
  for (let page = 0; page * 100 < order.ids.length; page++) result.push(...(await localHistory.getPage(page, 100, { orderIds: order.ids }, false)).items);
  return result;
}

export function rollCandidateImages(experiment: RollExperiment, history: LocalGenItem[]): Map<string, LocalGenItem> {
  const images = new Map<string, LocalGenItem>();
  const byModule = new Map(experiment.candidates.map(candidate => [rollCandidateModuleId(candidate.id), candidate]));
  for (const item of [...history].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))) {
    if (item.sourceChainId !== rollSourceId(experiment.id) || item.edit) continue;
    const candidate = item.modules?.map(module => byModule.get(module.id)).find(Boolean);
    if (!candidate || images.has(candidate.id)) continue;
    // 候选与图片由历史记录 modules 里的候选 ID 唯一关联（uuid），这就是最强归属依据：
    // 旧记录没有模板指纹，改过提示词也不能靠 prompt 比对把旧图丢掉；configKey 仅作来源信息保留。
    images.set(candidate.id, item);
  }
  return images;
}

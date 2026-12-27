import type { LocalGenItem } from '../types';
import { t } from './i18n';
import { isTrajectoryCoverId, trajectoryRecipe, trajectoryRow } from './labTrajectory';
import { findNaiModelInfo, isNaiMediumModel } from './naiModels';
import { diffTags } from './trajectoryDiff';
import type { TrajectoryNode } from './trajectoryGraph';

type Kind = 'start' | 'edit' | 'model' | 'character' | 'prompt' | 'negative' | 'artist' | 'settings' | 'size' | 'reference' | 'mask' | 'detached';
type Change = { kind: Kind; label: string };
const changed = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
const modeLabel = (item: LocalGenItem) => t(item.edit
  ? ({ inpaint: '局部重绘', outpaint: '扩图', 'image-to-image': '图生图' })[item.edit.operation] || '改图' : '文生图');

function modelChange(before?: string, after?: string) {
  const label = (id?: string) => id && (isNaiMediumModel(id) ? 'V5 Medium' : findNaiModelInfo(id)?.label);
  const a = label(before), b = label(after);
  if (!a || !b || a === b) return t('更换模型');
  const [v1, ...first] = a.split(' '), [v2, ...second] = b.split(' ');
  return v1 !== v2 ? v1 + ' → ' + v2 : first.join(' ') + ' → ' + second.join(' ');
}

function promptChanges(before: string, after: string, negative: boolean): Change[] {
  if (before === after) return [];
  const rows = diffTags(before, after);
  const additions = rows.filter(row => !row.before).length;
  const removals = rows.filter(row => !row.after).length;
  const weighted = rows.filter(row => row.before && row.after);
  const kind = negative ? 'negative' : 'prompt';
  const result: Change[] = [];
  if (additions > 0 && additions === removals) {
    result.push({ kind, label: t(negative ? '替换 {0} 个负面词' : '替换 {0} 个词', [additions]) });
  } else if (additions || removals) {
    const count = [additions && '+' + additions, removals && '−' + removals].filter(Boolean).join(' ');
    result.push({ kind, label: t(negative ? '{0} 个负面词' : '{0} 个词', [count]) });
  }
  if (weighted.length) {
    if (!negative && weighted.every(row => row.label.startsWith('artist:'))) result.push({ kind: 'artist', label: t('画师权重') });
    else result.push({ kind, label: t(negative ? '负面词权重' : '提示词权重') });
  }
  if (!result.length) result.push({ kind, label: t(negative ? '修改负面词' : '修改提示词') });
  return result;
}

/** 只比较父节点里实际用到的那张图。摘要不显示提示词原文、素材名、内部编号或种子。 */
export function trajectoryChanges(node: TrajectoryNode): Change[] {
  const current = node.items[0];
  const source = trajectoryRow(current).parentId;
  const parent = node.parent?.items.find(item => item.id === source);
  if (!parent) {
    if (isTrajectoryCoverId(current.id)) return [{ kind: 'start', label: t('封面') }];
    if (current.trajectory?.detached && current.trajectory.parentId) return [{ kind: 'detached', label: t('已断开') }];
    return [{ kind: current.edit ? 'edit' : 'start', label: source ? t('来源未载入') : modeLabel(current) }];
  }
  if (parent.edit?.operation !== current.edit?.operation) return [{ kind: 'edit', label: modeLabel(current) }];
  const a = trajectoryRecipe(parent), b = trajectoryRecipe(current);
  const changes: Change[] = [];
  const add = (kind: Kind, label: string) => changes.push({ kind, label });
  if (a.model !== b.model) add('model', modelChange(a.model, b.model));
  if (a.edit && b.edit) {
    if (a.edit.base !== b.edit.base || parent.trajectory?.baseMark !== current.trajectory?.baseMark) add('reference', t('更换底图'));
    if (parent.trajectory?.maskMark !== current.trajectory?.maskMark) add('mask', t('修改蒙版'));
    if (changed(a.edit.expansion, b.edit.expansion)) add('size', t('调整扩图范围'));
    if (a.edit.strength !== b.edit.strength && a.edit.strength != null && b.edit.strength != null)
      add('settings', t('强度 {0} → {1}', [a.edit.strength, b.edit.strength]));
    if (a.edit.noise !== b.edit.noise) add('settings', t('噪声'));
    if (a.edit.colorCorrect !== b.edit.colorCorrect) add('settings', t('色彩校正'));
    if (a.edit.focused !== b.edit.focused || a.edit.context !== b.edit.context || changed(a.edit.area, b.edit.area))
      add('edit', t('调整聚焦范围'));
  }
  const delta = b.characters.length - a.characters.length;
  if (delta) add('character', t('角色 {0}', [(delta > 0 ? '+' : '−') + Math.abs(delta)]));
  else if (changed(a.characters, b.characters) || a.useCoords !== b.useCoords) add('character', t('调整角色'));
  if (changed(a.vibes, b.vibes)) add('reference', t('氛围参考'));
  if (changed(a.references, b.references)) add('reference', t('精准参考'));
  changes.push(...promptChanges(a.prompt, b.prompt, false), ...promptChanges(a.negative, b.negative, true));
  if (a.width !== b.width || a.height !== b.height) add('size', b.width + ' × ' + b.height);
  if (a.scale !== b.scale) add('settings', 'CFG ' + a.scale + ' → ' + b.scale);
  if (a.steps !== b.steps) add('settings', t('{0} → {1} 步', [a.steps, b.steps]));
  if (a.sampler !== b.sampler) add('settings', t('采样器'));
  if (a.noiseSchedule !== b.noiseSchedule) add('settings', t('噪声调度'));
  if (a.quality !== b.quality) add('settings', t('质量预设'));
  if (a.uc !== b.uc) add('settings', t('负面预设'));
  if (a.cfgRescale !== b.cfgRescale) add('settings', t('引导重缩放'));
  if (a.variety !== b.variety) add('settings', 'Variety+');
  if (changed(a.transparent, b.transparent)) add('settings', t('透明背景'));
  if (!changes.length) add('settings', changed(a, b) ? t('调整参数') : t('再次生成'));
  return changes;
}

export function trajectorySummary(node: TrajectoryNode) {
  const changes = trajectoryChanges(node);
  const more = changes.length - 1;
  const { kind, label } = changes[0];
  return { kind, label, more, detail: changes.map(change => change.label).join(' · ') };
}

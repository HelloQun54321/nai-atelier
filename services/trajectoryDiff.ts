import type { LocalGenItem } from '../types';
import { hasConsistentStructuredHistoryPrompt } from './agentLabSync.mjs';
import { parsePromptTags } from './promptTags.mjs';
import { t } from './i18n';

export interface DiffRow {
  section: string;
  label: string;
  before: string;
  after: string;
  kind: 'same' | 'added' | 'removed' | 'changed';
}

const words = (prompt: string) => parsePromptTags(prompt).map(token => {
  const tag = (token.artistPrefix ? 'artist:' : '') + token.displayTag;
  const level = Math.min(token.groupLevel ?? 1, 256);
  const weight = token.groupKind === 'numeric' ? Number(token.groupWeight)
    : token.groupKind === 'brace' ? 1.05 ** level : token.groupKind === 'bracket' ? 1.05 ** -level : 1;
  return { tag, weight: String(Number(weight.toFixed(6))) };
});

/** 先匹配完全相等的项，再就近配对同名项。重复 Tag 不去重，调权不拆成增删两条。 */
export function diffTags(left: string, right: string) {
  const a = words(left), b = words(right);
  const taken = new Set<number>();
  const matches = b.map(word => {
    const exact = a.findIndex((w, i) => !taken.has(i) && w.tag === word.tag && w.weight === word.weight);
    if (exact >= 0) taken.add(exact);
    return exact;
  });
  const rows: { label: string; before: string; after: string }[] = [];
  b.forEach((word, i) => {
    if (matches[i] >= 0) return;
    const prior = a.findIndex((w, idx) => !taken.has(idx) && w.tag === word.tag);
    if (prior >= 0) taken.add(prior);
    rows.push({ label: word.tag, before: a[prior]?.weight || '', after: word.weight });
  });
  a.forEach((word, i) => {
    if (!taken.has(i)) rows.push({ label: word.tag, before: word.weight, after: '' });
  });
  return rows;
}

const sectionNames: Record<string, string> = {
  appearance: '外貌', wardrobe: '服饰', pose: '动作', expression: '表情', scene: '场景', camera: '镜头',
  extra: '补充', presentation: '画面表现',
};

const paramNames = {
  model: '模型', seed: 'Seed', width: '宽度', height: '高度', steps: '步数', scale: '提示词引导',
  sampler: '采样器', noiseSchedule: '噪声调度', cfgRescale: '引导重缩放', variety: 'Variety+',
  useCoords: '手动定位', transparent: '透明背景', transparentWeight: '透明背景权重', alphaMode: 'Alpha',
  qualityPresetId: '质量预设', ucPresetId: '负面预设', qualityToggle: '质量标签', ucPreset: '负面预设',
} as const;

function format(value: unknown): string {
  if (value == null || value === '') return '';
  if (typeof value === 'boolean') return t(value ? '开启' : '关闭');
  if (typeof value === 'number') return String(Number(value.toFixed(6)));
  return typeof value === 'string' ? value : '';
}

/** 仅输出受支持的创作字段。媒体、编码、内部状态与密钥摘要均不拼到对比文本中。 */
export function trajectoryDiff(a: LocalGenItem, b: LocalGenItem, full = false) {
  const rows: DiffRow[] = [];
  const add = (section: string, label: string, left: unknown, right: unknown) => {
    const before = format(left), after = format(right);
    if ((!before && !after) || (!full && before === after)) return;
    rows.push({ section, label, before, after,
      kind: before === after ? 'same' : !before ? 'added' : !after ? 'removed' : 'changed' });
  };
  const prompt = (section: string, left = '', right = '') => {
    if (full) { add(section, '', left, right); return; }
    if (left === right) return;
    const changes = diffTags(left, right);
    for (const change of changes) add(section, change.label, change.before, change.after);
    if (!changes.length) add(section, t('顺序与原文'), left, right);
  };
  const split = hasConsistentStructuredHistoryPrompt(a) && hasConsistentStructuredHistoryPrompt(b);
  if (split) {
    prompt(t('画风'), a.basePrompt, b.basePrompt);
    const left = a.modules ?? [], right = b.modules ?? [];
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      const x = left[i], y = right[i], section = t('模块') + ' · ' + (y?.name || x?.name || (i + 1));
      prompt(section, x?.content, y?.content);
      add(section, t('启用'), x?.isActive, y?.isActive);
      add(section, t('位置'), x?.position, y?.position);
    }
    const start = rows.length;
    const one = a.params._promptSections, two = b.params._promptSections;
    if (one && two) for (const key of new Set([...Object.keys(one), ...Object.keys(two)])) {
      const x = one[key as keyof typeof one], y = two[key as keyof typeof two];
      if (typeof x !== 'string' && typeof y !== 'string') continue;
      const title = t(sectionNames[key] ?? '自定义分栏');
      prompt(title, typeof x === 'string' ? x : '', typeof y === 'string' ? y : '');
    }
    if (rows.length === start || full) prompt(t('主体'), a.subjectPrompt, b.subjectPrompt);
  }
  if (!split || full || (!rows.length && a.prompt !== b.prompt)) prompt(t('正面提示词'), a.prompt, b.prompt);
  prompt(t('负面提示词'), a.negativePrompt, b.negativePrompt);

  const actors = a.params.characters ?? [], next = b.params.characters ?? [];
  for (let i = 0; i < Math.max(actors.length, next.length); i++) {
    const x = actors[i], y = next[i];
    const name = t('角色 {0}', [i + 1]) + (y?.name || x?.name ? ' · ' + (y?.name || x?.name) : '');
    add(name, t('启用'), x && x.enabled !== false, y && y.enabled !== false);
    const sectionStart = rows.length;
    for (const key of new Set([...Object.keys(x?.sections ?? {}), ...Object.keys(y?.sections ?? {})])) {
      const field = key as keyof NonNullable<typeof x.sections>;
      prompt(name + ' · ' + t(sectionNames[key] ?? '自定义分栏'), x?.sections?.[field], y?.sections?.[field]);
    }
    if (sectionStart === rows.length || full) prompt(name, x?.prompt, y?.prompt);
    prompt(name + ' · ' + t('负面词'), x?.negativePrompt, y?.negativePrompt);
    add(name, 'X', x?.x, y?.x);
    add(name, 'Y', x?.y, y?.y);
  }
  for (const key of Object.keys(paramNames) as (keyof typeof paramNames)[]) {
    add(t('生成参数'), t(paramNames[key]), a.params[key], b.params[key]);
  }
  const mode = (item: LocalGenItem) => t(item.edit ? ({ 'image-to-image': '图生图', inpaint: '局部重绘', outpaint: '扩图' })[item.edit.operation] : '文生图');
  add(t('生成参数'), t('模式'), mode(a), mode(b));
  const media = (label: string, left: unknown, right: unknown) => {
    const first = !!left, second = !!right;
    if (!first && !second) return;
    const same = JSON.stringify(left) === JSON.stringify(right);
    add(t('图片素材'), label, first ? t('已使用') : '', second ? t(first && !same ? '已更换' : '已使用') : '');
  };
  media(t('底图'), a.edit?.parentHistoryId || a.trajectory?.baseMark, b.edit?.parentHistoryId || b.trajectory?.baseMark);
  media(t('蒙版'), a.trajectory?.maskMark || a.edit?.maskAvailable, b.trajectory?.maskMark || b.edit?.maskAvailable);
  for (const [key, label] of Object.entries({ strength: '强度', noise: '噪声', colorCorrect: '色彩校正',
    focused: '聚焦', minimumContextArea: '上下文范围' })) {
    const field = key as keyof NonNullable<LocalGenItem['edit']>;
    add(t('图片编辑'), t(label), a.edit?.[field], b.edit?.[field]);
  }
  for (const key of ['top', 'bottom', 'left', 'right'] as const) {
    add(t('扩图'), t(({ top: '上', bottom: '下', left: '左', right: '右' })[key]), a.edit?.canvasExpansion?.[key], b.edit?.canvasExpansion?.[key]);
  }
  for (const key of ['vibes', 'characterReferences'] as const) {
    const x = a.params[key], y = b.params[key];
    const title = t(key === 'vibes' ? '氛围参考' : '精准参考');
    add(title, t('启用'), x?.enabled, y?.enabled);
    const slots = (item: LocalGenItem) => (item.params[key]?.slots ?? []).map(slot => {
      if ('assetId' in slot) return { id: slot.assetId, name: slot.assetName, type: slot.type, strength: slot.strength,
        fidelity: slot.fidelity, outfit: slot.preferSameOutfit, information: slot.informationExtracted };
      return { id: slot.encodingId, name: slot.vibeName, strength: slot.effectiveStrength ?? slot.strength, information: slot.informationExtracted };
    });
    const left = slots(a), right = slots(b);
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      const section = title + ' ' + (i + 1), l = left[i], r = right[i];
      media(section, l?.id, r?.id);
      add(section, t('名称'), l?.name, r?.name);
      add(section, t('强度'), l?.strength, r?.strength);
      add(section, t('信息提取'), l?.information, r?.information);
      add(section, t('保真度'), l?.fidelity, r?.fidelity);
      add(section, t('类型'), l?.type, r?.type);
      add(section, t('优先同款服装'), l?.outfit, r?.outfit);
    }
  }
  add(t('氛围参考'), t('归一化'), a.params.vibes?.normalizeStrengths, b.params.vibes?.normalizeStrengths);
  media(t('内嵌氛围参考'), a.params.vibes?.embedded, b.params.vibes?.embedded);
  return rows;
}

import type { LabTrajectoryLink, LocalGenItem } from '../types';
import type { GenerationJobDescriptor } from '../worker/generationJobs.mjs';

const validId = (id: unknown): id is string =>
  typeof id === 'string' && id.length > 0 && id.length <= 200 && !/[\s\u0000-\u001f]/u.test(id) && !id.startsWith('__');

export function readTrajectoryLink(value: unknown): LabTrajectoryLink | undefined {
  if (!value || typeof value !== 'object') return;
  const link = value as Partial<LabTrajectoryLink>;
  if (!validId(link.groupId)) return;
  const mark = (id: unknown) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
  return {
    groupId: link.groupId,
    ...(validId(link.parentId) ? { parentId: link.parentId } : {}),
    ...(link.assistant === true ? { assistant: true } : {}),
    ...(mark(link.baseMark) ? { baseMark: link.baseMark } : {}),
    ...(mark(link.maskMark) ? { maskMark: link.maskMark } : {}),
  };
}

export interface TrajectoryRow { id: string; parentId?: string; groupId?: string }

export function trajectoryRow(item: LocalGenItem): TrajectoryRow {
  return { id: item.id, parentId: item.trajectory?.parentId ?? item.edit?.parentHistoryId, groupId: item.trajectory?.groupId };
}

/** 只沿确切的父图和同组关系走。缺失的父图不补造，也不连接两张恰好连续生成的旧图。 */
export function relatedHistoryIds(rows: TrajectoryRow[], id: string): string[] {
  const edges = new Map<string, string[]>();
  const groups = new Map<string, string>();
  for (const row of rows) edges.set(row.id, []);
  if (!edges.has(id)) return [];
  for (const row of rows) {
    const sibling = row.groupId && groups.get(row.groupId);
    if (row.groupId && !sibling) groups.set(row.groupId, row.id);
    for (const other of [row.parentId, sibling]) {
      if (other && other !== row.id && edges.has(other)) {
        edges.get(other)!.push(row.id);
        edges.get(row.id)!.push(other);
      }
    }
  }
  const found = new Set([id]);
  for (const key of found) for (const neighbor of edges.get(key)!) found.add(neighbor);
  return [...found];
}

type Recipe = GenerationJobDescriptor['history'];

// 顺序无关的对象属性不产生分支。图片种子、计费和耗时始终按图保留，不决定分组。
function recipeKey(item: Recipe) {
  const { seed: _seed, _local_generation_duration_ms: _duration, ...params } = item.params;
  const { estimatedCost: _cost, actualCost: _actual, keyHash: _key, settlementStatus: _status,
    maskData: _data, maskAvailable: _maskAvailable, promptSource: _source, baseImageSource: _base, ...edit } = item.edit ?? {};
  return JSON.stringify([item.basePrompt, item.subjectPrompt, item.modules, item.prompt, item.negativePrompt || '', params, edit],
    (_, value) => value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
}

async function imageMark(data?: string) {
  if (!data) return;
  // 非安全上下文可能没有 SubtleCrypto。无法判断素材是否一致时保守分组，不能阻断生成。
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
    return [...new Uint8Array(digest, 0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch { return undefined; }
}

/** 仅在本地任务描述构建完毕后补充历史元数据，不改变发给模型的 payload。 */
export async function withTrajectory(
  descriptor: GenerationJobDescriptor, previous: LocalGenItem | undefined, groupId: string, assistant: boolean,
): Promise<GenerationJobDescriptor> {
  const { history, editMask, payload } = descriptor;
  const baseId = history.edit?.parentHistoryId;
  const rawBase = history.edit && !baseId && typeof payload.parameters.image === 'string' ? payload.parameters.image : undefined;
  const [baseMark, maskMark] = await Promise.all([imageMark(rawBase), imageMark(editMask)]);
  const prev = previous?.trajectory;
  const sameBase = history.edit
    ? previous?.edit?.operation === history.edit.operation && (baseId
      ? previous.edit.parentHistoryId === baseId
      : !!baseMark && baseMark === prev?.baseMark)
    : !previous?.edit;
  const canGroup = previous && prev && sameBase && (!editMask || maskMark) && maskMark === prev.maskMark
    && recipeKey(history) === recipeKey(previous);
  const parentId = canGroup ? prev.parentId : !history.edit || sameBase ? previous?.id : baseId;
  const trajectory: LabTrajectoryLink = {
    groupId: canGroup ? prev.groupId : groupId,
    ...(validId(parentId) ? { parentId } : {}),
    ...(assistant ? { assistant: true } : {}),
    ...(baseMark ? { baseMark } : {}),
    ...(maskMark ? { maskMark } : {}),
  };
  return { ...descriptor, history: { ...history, trajectory } };
}

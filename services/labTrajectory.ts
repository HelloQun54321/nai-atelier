import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { compileCharacterContent, getEditableGlobalNegative, hasCharacterSections } from './agentLabSync.mjs';
import { DEFAULT_NAI_MODEL, getNaiModelFixedSettings } from './naiModels';
import { resolvePresetId } from './naiPresetIds';
import { normalizeNoiseSchedule } from './naiNoiseSchedule.mjs';
import type { LabTrajectoryLink, LocalGenItem } from '../types';
import type { GenerationJobDescriptor } from '../worker/generationJobs.mjs';

export const validTrajectoryId = (id: unknown): id is string =>
  typeof id === 'string' && id.length > 0 && id.length <= 200 && !/[\s\u0000-\u001f]/u.test(id) && !id.startsWith('__');

/** 独立封面只作为当前串的轨迹起点。更换封面产生新引用，不挪动已生成的分支。 */
export const trajectoryCoverId = (chainId: string, imageUrl: string) =>
  'cover:' + bytesToHex(sha256(utf8ToBytes(JSON.stringify([chainId, imageUrl]))).subarray(0, 16));

export const isTrajectoryCoverId = (id?: string | null) => !!id && /^cover:[a-f0-9]{32}$/.test(id);

export function readTrajectoryLink(value: unknown): LabTrajectoryLink | undefined {
  if (!value || typeof value !== 'object') return;
  const link = value as Partial<LabTrajectoryLink>;
  if (!validTrajectoryId(link.groupId)) return;
  const size = link.recipeSize;
  const mark = (id: unknown) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
  return {
    groupId: link.groupId,
    ...(validTrajectoryId(link.parentId) ? { parentId: link.parentId } : {}),
    ...(link.detached === true ? { detached: true } : {}),
    ...(Array.isArray(size) && size.length === 2 && size.every(n => Number.isSafeInteger(n) && n > 0) ? { recipeSize: size } : {}),
    ...(link.assistant === true ? { assistant: true } : {}),
    ...(mark(link.baseMark) ? { baseMark: link.baseMark } : {}),
    ...(mark(link.maskMark) ? { maskMark: link.maskMark } : {}),
  };
}

export interface TrajectoryRow { id: string; parentId?: string; groupId?: string }

export function trajectoryRow(item: LocalGenItem): TrajectoryRow {
  return { id: item.id, parentId: item.trajectory?.detached ? undefined : item.trajectory?.parentId ?? item.edit?.parentHistoryId, groupId: item.trajectory?.groupId };
}

/** 只沿确切的父图和同组关系走。缺失的父图不补造，也不连接两张恰好连续生成的旧图。 */
export function relatedHistoryIds(rows: TrajectoryRow[], id: string): string[] {
  const edges = new Map<string, string[]>();
  const groups = new Map<string, string>();
  for (const row of rows) edges.set(row.id, []);
  // 只有独立封面不会入库。用其明确的引用找齐各分支，查询结果仍只返回实际存在的记录。
  const covers = new Set<string>();
  for (const row of rows) {
    if (row.parentId && !edges.has(row.parentId) && isTrajectoryCoverId(row.parentId)) {
      edges.set(row.parentId, []);
      covers.add(row.parentId);
    }
    const sibling = row.groupId && groups.get(row.groupId);
    if (row.groupId && !sibling) groups.set(row.groupId, row.id);
    for (const other of [row.parentId, sibling]) {
      if (other && other !== row.id && edges.has(other)) {
        edges.get(other)!.push(row.id);
        edges.get(row.id)!.push(other);
      }
    }
  }
  if (!edges.has(id)) return [];
  const found = new Set([id]);
  for (const key of found) for (const neighbor of edges.get(key)!) found.add(neighbor);
  for (const cover of covers) found.delete(cover);
  return [...found];
}

type Recipe = GenerationJobDescriptor['history'];

/** 取实际参与生成的内容。分栏、角色名、锁、未启用素材和耗时不应拆开同一组抽卡。 */
export function trajectoryRecipe(item: Recipe) {
  const { params: p, edit } = item;
  const fixed = getNaiModelFixedSettings(p.model);
  const [width, height] = item.trajectory?.recipeSize ?? [p.width, p.height];
  const characters = (Array.isArray(p.characters) ? p.characters : [])
    .filter(c => c.enabled !== false && (c.prompt?.trim() || hasCharacterSections(c)))
    .map(c => {
      const role = compileCharacterContent(c, (p as { _characterSectionsNegatives?: Record<string, unknown> })._characterSectionsNegatives);
      return { prompt: role.prompt, negative: fixed ? '' : role.negativePrompt || '', ...(p.useCoords ? { x: c.x, y: c.y } : {}) };
    });
  const vibes = (!edit || edit.operation === 'image-to-image') && p.vibes?.enabled && p.vibes.slots?.length
    ? p.vibes.slots.map(slot => [slot.encodingId, slot.informationExtracted, slot.effectiveStrength ?? slot.strength]) : undefined;
  const references = p.characterReferences?.enabled && p.characterReferences.slots?.length
    ? p.characterReferences.slots.map(slot => [slot.assetId, slot.type, slot.strength, slot.fidelity, !!slot.preferSameOutfit, slot.informationExtracted]) : undefined;
  return {
    prompt: item.prompt,
    negative: fixed ? '' : getEditableGlobalNegative(item.negativePrompt || '', p._promptSections),
    characters, useCoords: !!characters.length && !!p.useCoords, vibes, references,
    model: p.model?.trim() || DEFAULT_NAI_MODEL, width, height, steps: p.steps, scale: p.scale, sampler: p.sampler,
    noiseSchedule: normalizeNoiseSchedule(p.noiseSchedule), variety: !!p.variety, cfgRescale: p.cfgRescale ?? 0,
    quality: resolvePresetId(p, 'quality'), uc: fixed?.ucPresetId ?? resolvePresetId(p, 'uc'),
    transparent: p.transparent ? [p.transparentWeight ?? 1, p.alphaMode ?? 'straight'] : undefined,
    edit: edit && {
      operation: edit.operation, base: edit.parentHistoryId, strength: edit.strength, noise: edit.noise, colorCorrect: !!edit.colorCorrect,
      focused: !!edit.focused, context: edit.focused ? edit.minimumContextArea ?? edit.contextArea : undefined,
      area: edit.focused && edit.focusedArea ? [edit.focusedArea.x, edit.focusedArea.y, edit.focusedArea.width, edit.focusedArea.height] : undefined,
      size: [edit.requestWidth, edit.requestHeight], inverted: !!edit.maskInverted, fullMask: !!edit.fullSizeMask,
      expansion: edit.canvasExpansion && [edit.canvasExpansion.top, edit.canvasExpansion.right, edit.canvasExpansion.bottom, edit.canvasExpansion.left],
    },
  };
}

async function imageMark(data?: string) {
  if (!data) return;
  // 手机通过局域网 HTTP 访问时没有 SubtleCrypto，沿用项目已有的同算法实现。
  try {
    const bytes = utf8ToBytes(data);
    const digest = globalThis.crypto?.subtle ? new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)) : sha256(bytes);
    return bytesToHex(digest.subarray(0, 16));
  } catch { return undefined; }
}

export function sameTrajectoryRecipe(a: Recipe, b: Recipe) {
  if (a.edit && !a.edit.parentHistoryId && !a.trajectory?.baseMark) return false;
  if ((a.edit?.maskAvailable && !a.trajectory?.maskMark) || (b.edit?.maskAvailable && !b.trajectory?.maskMark)) return false;
  return a.trajectory?.baseMark === b.trajectory?.baseMark && a.trajectory?.maskMark === b.trajectory?.maskMark
    && JSON.stringify(trajectoryRecipe(a)) === JSON.stringify(trajectoryRecipe(b));
}

/** 仅补充历史元数据。null 是主动新起点，底图仍用于真正的编辑和还原。 */
export async function withTrajectory(
  descriptor: GenerationJobDescriptor, previous: LocalGenItem | null | undefined, groupId: string, assistant: boolean,
): Promise<GenerationJobDescriptor> {
  const { history, editMask, payload } = descriptor;
  const baseId = history.edit?.parentHistoryId;
  const rawBase = history.edit && !baseId && typeof payload.parameters.image === 'string' ? payload.parameters.image : undefined;
  const [baseMark, maskMark] = await Promise.all([imageMark(rawBase), imageMark(editMask)]);
  const prev = previous?.trajectory;
  const sameBase = history.edit && previous?.edit?.operation === history.edit.operation && (baseId
    ? previous.edit.parentHistoryId === baseId : !!baseMark && baseMark === prev?.baseMark);
  const trajectory: LabTrajectoryLink = {
    groupId,
    ...(assistant ? { assistant: true } : {}),
    ...(baseMark ? { baseMark } : {}),
    ...(maskMark ? { maskMark } : {}),
  };
  if (previous && prev && (!editMask || maskMark) && sameTrajectoryRecipe({ ...history, trajectory }, previous)) {
    trajectory.groupId = prev.groupId;
    if (prev.parentId) trajectory.parentId = prev.parentId;
    if (prev.detached) trajectory.detached = true;
  } else if (previous === null) {
    if (baseId) trajectory.detached = true;
  } else {
    const parentId = !history.edit || sameBase || (!baseId && isTrajectoryCoverId(previous?.id)) ? previous?.id : baseId;
    if (validTrajectoryId(parentId)) trajectory.parentId = parentId;
  }
  return { ...descriptor, history: { ...history, trajectory } };
}

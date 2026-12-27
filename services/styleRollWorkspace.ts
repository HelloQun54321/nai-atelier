import type { LocalGenItem } from '../types';
import type { RollCandidate, RollExperiment } from './styleRoll';
import { currentRollRound } from './styleRollWorkflow';

export interface RollWorkspaceView { filter: string; roundId: string; query: string; sort: string }

const normalized = (value: string) => value.trim().toLowerCase().replaceAll('_', ' ');

/** 收藏只看已出图的候选：未出图的配方既不算已收藏，也不算未收藏图片。 */
export function rollFavoriteMatches(candidate: RollCandidate, images: Map<string, LocalGenItem>, favoriteIds: ReadonlySet<string>, favorite: boolean) {
  return images.has(candidate.id) && favoriteIds.has(candidate.id) === favorite;
}

export function rollWorkspaceCandidates(experiment: RollExperiment, images: Map<string, LocalGenItem>, view: RollWorkspaceView, chineseNames?: Map<string, string>, favoriteIds: ReadonlySet<string> = new Set()) {
  const round = experiment.rounds.find(item => item.id === view.roundId);
  const query = normalized(view.query);
  // 旧版本曾把补图写成新一轮；只认候选首次出现的位置。没有轮次的旧记录仍按时间展示。
  const order = new Map<string, { round: number; index: number }>();
  experiment.rounds.forEach((item, round) => item.candidateIds.forEach((id, index) => {
    if (!order.has(id)) order.set(id, { round, index });
  }));
  const original = new Map(experiment.candidates.map((candidate, index) => [candidate.id, index]));
  return experiment.candidates.filter((candidate, index) => {
    if (view.roundId && (!round || experiment.rounds[order.get(candidate.id)?.round ?? -1] !== round)) return false;
    // 归档只是历史遗留状态（丢弃已改为直接删除），任何视图都不再显示。
    if (candidate.archived) return false;
    if (view.filter === 'pending' && images.has(candidate.id)) return false;
    if (view.filter === 'unsaved' && (!images.has(candidate.id) || candidate.savedChainId)) return false;
    if (view.filter === 'saved' && !candidate.savedChainId) return false;
    if (view.filter === 'favorited' && !rollFavoriteMatches(candidate, images, favoriteIds, true)) return false;
    return !query || String(index + 1) === query || `#${index + 1}` === query || candidate.tags.some(tag =>
      normalized(tag.tag).includes(query) || (chineseNames?.get(normalized(tag.tag)) || '').toLowerCase().includes(query));
  }).sort((a, b) => {
    const left = order.get(a.id), right = order.get(b.id);
    const direction = view.sort === 'old' ? 1 : -1;
    if (left && right) return direction * (left.round - right.round) || left.index - right.index;
    if (left || right) return left ? direction : -direction;
    return direction * (a.createdAt - b.createdAt || original.get(a.id)! - original.get(b.id)!);
  });
}

/** 展示按钮与实际提交使用同一范围，不把历史缺图冒充成本轮待生成。 */
export function rollPendingCandidates(experiment: RollExperiment, images: Map<string, LocalGenItem>, ids?: readonly string[]) {
  const round = currentRollRound(experiment);
  const scope = ids ?? (round && !round.closedAt ? round.candidateIds : []);
  const byId = new Map(experiment.candidates.map(candidate => [candidate.id, candidate]));
  const pending: RollCandidate[] = [];
  for (const id of new Set(scope)) {
    const candidate = byId.get(id);
    if (candidate && !candidate.archived && !images.has(id)) pending.push(candidate);
  }
  return pending;
}

/** 任务批次独立于抽取轮次。补图可以跨轮，失败或中断后只继续原提交中未完成的部分。 */
export interface RollBatch {
  experimentId: string;
  candidateIds: string[];
  completed?: number;
}

export function rollBatchView(experiment: RollExperiment, images: Map<string, LocalGenItem>, batch?: RollBatch) {
  const round = currentRollRound(experiment);
  const ids = batch?.experimentId === experiment.id ? batch.candidateIds : round && !round.closedAt ? round.candidateIds : [];
  const completed = batch?.experimentId === experiment.id ? batch.completed ?? 0 : 0;
  const pending = rollPendingCandidates(experiment, images, ids.slice(completed));
  const positions = new Map(ids.map((id, index) => [id, { index: index + 1, total: ids.length }]));
  return { positions, pending, nextId: pending[0]?.id };
}

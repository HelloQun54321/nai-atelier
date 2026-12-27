import type { LabTrajectoryLink, LocalGenItem } from '../types';
import { createUuid } from './id';
import { readTrajectoryLink, validTrajectoryId } from './labTrajectory';

export interface TrajectoryBranchChange {
  id: string;
  groupId: string;
  parentId: string;
  detached: boolean;
}

/** 只能切换已有连线。旧编辑图第一次断开时才补独立分组，主动另起的路线没有可恢复的父图。 */
export function trajectoryBranchChange(
  item: Pick<LocalGenItem, 'id' | 'trajectory' | 'edit'>, detached: boolean,
): TrajectoryBranchChange | undefined {
  const link = readTrajectoryLink(item.trajectory);
  const parentId = link?.parentId ?? (!link?.detached ? item.edit?.parentHistoryId : undefined);
  if (!validTrajectoryId(parentId) || parentId === item.id || !!link?.detached === detached) return;
  return { id: item.id, groupId: link?.groupId ?? createUuid(), parentId, detached };
}

/** 只改分组的来源状态，保留每张图自己的底图、蒙版指纹和助手标志。 */
export function applyTrajectoryBranch<T extends Pick<LocalGenItem, 'id' | 'trajectory'>>(item: T, change: TrajectoryBranchChange): T {
  if (item.id !== change.id && item.trajectory?.groupId !== change.groupId) return item;
  const { groupId, parentId, detached } = change;
  const trajectory: LabTrajectoryLink = { ...item.trajectory, groupId, parentId };
  if (detached) trajectory.detached = true;
  else delete trajectory.detached;
  return { ...item, trajectory };
}

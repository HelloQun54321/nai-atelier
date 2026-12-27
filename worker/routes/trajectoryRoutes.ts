import { isTrajectoryCoverId, readTrajectoryLink, validTrajectoryId } from '../../services/labTrajectory';
import { trajectoryBranchChange } from '../../services/trajectoryBranch';
import { error, json, parseStoredJson, type RouteContext } from './types';

/** 同组一次写入，只允许断开和恢复原来的父图。客户端不能指定目标分组或新父图。 */
export async function changeHistoryBranch({ currentUser, db, request }: RouteContext) {
  if (currentUser.role === 'guest') return error('Forbidden', 403);
  const body = await request.json() as { id?: unknown; detached?: unknown };
  if (!validTrajectoryId(body?.id) || typeof body.detached !== 'boolean') return error('无效的轨迹操作', 400);
  const owner = currentUser.id;
  const row = await db.prepare('SELECT params FROM local_generation_history WHERE user_id = ? AND id = ?')
    .bind(owner, body.id).first<{ params: string }>();
  if (!row) return error('图片不存在', 404);
  const stored = parseStoredJson(row.params, {});
  const link = readTrajectoryLink(stored?._local_trajectory);
  const change = trajectoryBranchChange({ id: body.id, trajectory: link, edit: stored?._local_edit }, body.detached);
  if (!change) return error('这条连线已变化', 409);

  // 显式校验所选图片的旧值，防止跨窗口的过期操作覆盖新状态。单条 UPDATE 同时更新全部抽卡。
  const result = await db.prepare(`
    UPDATE local_generation_history
       SET params = json_set(params, '$._local_trajectory.groupId', ?, '$._local_trajectory.parentId', ?,
                             '$._local_trajectory.detached', json(?))
     WHERE user_id = ? AND json_valid(params)
       AND (id = ? OR json_extract(params, '$._local_trajectory.groupId') = ?)
       AND EXISTS (SELECT 1 FROM local_generation_history WHERE user_id = ? AND id = ? AND params = ?)
       AND (? = 1 OR EXISTS (SELECT 1 FROM local_generation_history WHERE user_id = ? AND id = ?))
  `).bind(change.groupId, change.parentId, JSON.stringify(change.detached), owner, change.id, link?.groupId ?? null,
    owner, change.id, row.params, isTrajectoryCoverId(link?.parentId) ? 1 : 0, owner, change.parentId).run();
  if (!result.meta?.changes) return error('来源图片已不可用或连线已变化', 409);
  return json({ change });
}

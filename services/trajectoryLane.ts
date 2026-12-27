import type { LocalGenItem } from '../types';
import type { GenerationJobDescriptor } from '../worker/generationJobs.mjs';
import { sameTrajectoryRecipe, withTrajectory } from './labTrajectory';
import { createUuid } from './id';

/** 一条草稿的一个模式。主动换来源会换实例，旧回执只能更新旧实例。 */
export class TrajectoryLane {
  private readonly id = createUuid();
  private serial = 0;
  private accepted = 0;
  private pending = new Map<string, { order: number; history: GenerationJobDescriptor['history'] }>();
  private restoring?: Promise<LocalGenItem | undefined>;
  constructor(public origin?: LocalGenItem | null) {}

  restore(load: Promise<LocalGenItem | undefined>) {
    const restoring = this.restoring = load;
    return load.then(item => {
      if (this.restoring !== restoring) return false;
      this.origin = item;
      this.restoring = undefined;
      return true;
    }, () => {
      if (this.restoring === restoring) this.restoring = undefined;
      return false;
    });
  }

  async prepare(descriptor: GenerationJobDescriptor, assistant: boolean) {
    const order = ++this.serial;
    const groupId = createUuid();
    if (this.restoring) await this.restoring.catch(() => undefined);
    const previous = this.origin;
    let job = await withTrajectory(descriptor, previous, groupId, assistant);
    // 大蒙版计算期间前一张可能刚刚保存。起点实例未换才能接上这个结果。
    if (previous !== this.origin && this.accepted < order) job = await withTrajectory(descriptor, this.origin, groupId, assistant);
    const pending = [...this.pending].filter(([, entry]) => entry.order < order && entry.order >= this.accepted)
      .sort((a, b) => b[1].order - a[1].order);
    const prior = pending.map(([token, entry]) => ({ token, same: sameTrajectoryRecipe(job.history, entry.history) }));
    // 两把 Key 同时出图时可能谁都还没有回执，重复抽卡仍应共享分组。
    const candidate = pending[0]?.[1].history.trajectory;
    if (candidate && prior[0]?.same && job.history.trajectory) job.history.trajectory.groupId = candidate.groupId;
    job.trajectoryQueue = { lane: this.id, groupId, prior };
    return { job, track: (token: string) => this.pending.set(token, { order, history: job.history }) };
  }

  record(token: string, item: LocalGenItem) {
    const task = this.pending.get(token);
    if (!task || !item.trajectory || task.order < this.accepted || item.id === this.origin?.id) return false;
    this.restoring = undefined;
    this.accepted = task.order;
    this.origin = item;
    return true;
  }

  finish(token: string) { this.pending.delete(token); }
}

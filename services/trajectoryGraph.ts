import type { LocalGenItem } from '../types';
import { trajectoryRow } from './labTrajectory';

export interface TrajectoryNode {
  id: string;
  version: number;
  items: LocalGenItem[];
  parent?: TrajectoryNode;
  children: TrajectoryNode[];
  x: number;
  y: number;
  hiddenCount: number;
}

export const CARD_WIDTH = 144;
export const CARD_HEIGHT = 198;
const column = CARD_WIDTH + 66;
const row = CARD_HEIGHT + 36;

export function layoutTrajectory(history: LocalGenItem[], collapsed: ReadonlySet<string>) {
  const byImage = new Map<string, TrajectoryNode>();
  const byGroup = new Map<string, TrajectoryNode>();
  const ordered = [...history].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  for (const item of ordered) {
    if (byImage.has(item.id)) continue;
    const key = item.trajectory ? 'group:' + item.trajectory.groupId : 'image:' + item.id;
    let node = byGroup.get(key);
    if (!node) {
      node = { id: key, version: byGroup.size + 1, items: [], children: [], x: 0, y: 0, hiddenCount: 0 };
      byGroup.set(key, node);
    }
    node.items.push(item);
    byImage.set(item.id, node);
  }
  // 父图可以晚于子图导入。先收齐索引，再连接，截断意外自环与历史环。
  for (const node of byGroup.values()) {
    const parent = byImage.get(trajectoryRow(node.items[0]).parentId ?? '');
    if (!parent || parent === node) continue;
    let ancestor: TrajectoryNode | undefined = parent;
    while (ancestor && ancestor !== node) ancestor = ancestor.parent;
    if (ancestor) continue;
    node.parent = parent;
    parent.children.push(node);
  }
  const roots = [...byGroup.values()].filter(node => !node.parent);
  const stack = [...roots].reverse();
  const all: TrajectoryNode[] = [];
  const visible: TrajectoryNode[] = [];
  const hidden = new Set<string>();
  let cursor = 0;
  let width = 0;
  while (stack.length) {
    const node = stack.pop()!;
    all.push(node);
    if (node.parent && (hidden.has(node.parent.id) || collapsed.has(node.parent.id))) hidden.add(node.id);
    if (!hidden.has(node.id)) {
      node.x = node.parent ? node.parent.x + column : 0;
      width = Math.max(width, node.x + CARD_WIDTH);
      if (!node.children.length || collapsed.has(node.id)) {
        node.y = cursor;
        cursor += row;
      }
      visible.push(node);
    }
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  for (let i = all.length - 1; i >= 0; i--) {
    const node = all[i];
    if (node.parent) node.parent.hiddenCount += node.hiddenCount + 1;
    if (node.children.length && !collapsed.has(node.id)) {
      node.y = (node.children[0].y + node.children[node.children.length - 1].y) / 2;
    }
  }
  return { byImage, visible, width, height: Math.max(0, cursor - row + CARD_HEIGHT) };
}

export type GraphView = { x: number; y: number; scale: number };

export function zoomAt(view: GraphView, point: { x: number; y: number }, scale: number): GraphView {
  const next = Math.max(0.08, Math.min(2.5, scale));
  const factor = next / view.scale;
  return { scale: next, x: point.x - (point.x - view.x) * factor, y: point.y - (point.y - view.y) * factor };
}

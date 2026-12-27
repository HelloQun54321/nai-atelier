import { createContext, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { GenerationMode, LocalGenItem } from '../../types';
import { localHistory } from '../../services/localHistory';
import { applyTrajectoryBranch } from '../../services/trajectoryBranch';
import { isTrajectoryCoverId, relatedHistoryIds, trajectoryRow } from '../../services/labTrajectory';
import { layoutTrajectory, type GraphView, type TrajectoryNode } from '../../services/trajectoryGraph';
import { t } from '../../services/i18n';
import { readMediaQueryMatches, subscribeMediaQuery } from '../../services/sharedObservers';
import { useMobileHistoryLayer } from '../MobileUI';

const compactQuery = '(width < 64rem)';
const subscribeCompact = (listener: () => void) => subscribeMediaQuery(compactQuery, listener);
const readCompact = () => readMediaQueryMatches(compactQuery);

interface Options {
  scope: string;
  active: boolean;
  mode: GenerationMode;
  history: LocalGenItem[];
  preview?: LocalGenItem | null;
  origin?: LocalGenItem;
  lastSaved?: LocalGenItem;
  selection?: { mode: GenerationMode; id: string };
  fresh: boolean;
  onSetOrigin: (item: LocalGenItem | null) => void;
  hasQueued: boolean;
  busy: boolean;
  onContinue: (item: LocalGenItem, reuseMask?: boolean) => Promise<boolean>;
  notify: (message: string, type?: 'success' | 'error') => void;
}

export function useTrajectoryView(options: Options) {
  const { scope, mode, history, preview, origin, notify } = options;
  const [open, setOpen] = useState(false);
  const compact = useSyncExternalStore(subscribeCompact, readCompact, () => false);
  const [editorOnly, setEditorOnly] = useState(false);
  const [canvasOnly, setCanvasOnly] = useState(false);
  const panel = compact ? (editorOnly ? 'edit' : 'canvas') : (canvasOnly ? 'canvas' : 'split');
  const [chosen, setChosen] = useState<LocalGenItem>();
  const [priorOrigin, setPriorOrigin] = useState<LocalGenItem>();
  const [external, setExternal] = useState<LocalGenItem[]>([]);
  const [filter, setFilter] = useState<string>();
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [pending, setPending] = useState(false);
  const [revision, refresh] = useState(0);
  const [compare, setCompare] = useState<LocalGenItem[]>([]);
  const [navigation, navigate] = useState(0);
  const loaded = useRef(new Set<string>());
  const viewport = useRef<{ scope: string; target: string; width: number; height: number; view: GraphView } | null>(null);
  const root = chosen ?? origin ?? preview ?? history[0];
  const selected = open ? root : undefined;
  const selectedId = selected?.id;
  const historyRef = useRef(history);
  historyRef.current = history;
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    setOpen(false);
    setEditorOnly(false);
    setCanvasOnly(false);
    setExternal([]);
    setCollapsed(new Set());
    viewport.current = null;
  }, [scope]);
  useEffect(() => {
    setChosen(undefined);
    setPriorOrigin(undefined);
    setCompare([]);
    setFilter(undefined);
  }, [scope, mode]);

  // 其他窗口替换封面时，只清掉已失效的独立封面，保留正在浏览的真实历史和分支。
  const coverId = history.find(item => isTrajectoryCoverId(item.id))?.id;
  useEffect(() => {
    const stale = (item?: LocalGenItem) => isTrajectoryCoverId(item?.id) && item?.id !== coverId;
    setChosen(item => stale(item) ? undefined : item);
    setPriorOrigin(item => stale(item) ? undefined : item);
    setCompare(items => items.some(stale) ? [] : items);
  }, [coverId]);

  // 显式导入需要回到新来源，即使之前浏览的是另一条路线。直接点过的新预览仍可单独打开。
  const stalePreview = useRef<string | undefined>(undefined);
  const lastSelection = useRef(options.selection);
  useEffect(() => { stalePreview.current = undefined; }, [scope, mode, preview?.id]);
  useEffect(() => {
    const request = options.selection;
    if (request === lastSelection.current) return;
    lastSelection.current = request;
    if (!request || request.mode !== mode) return;
    stalePreview.current = request.id === preview?.id ? undefined : preview?.id;
    setChosen(undefined);
    setPriorOrigin(undefined);
    setFilter(undefined);
    setCompare([]);
    navigate(n => n + 1);
  }, [options.selection, mode, preview?.id]);

  // 只跟随这个草稿实际接纳的新结果。切换模式、回看历史或迟到的任务都不抢焦点。
  const seenSave = useRef(options.lastSaved);
  useEffect(() => {
    if (seenSave.current === options.lastSaved || (open && compare.length)) return;
    seenSave.current = options.lastSaved;
    if (!options.lastSaved || options.lastSaved.id !== origin?.id) return;
    setPriorOrigin(undefined);
    if (!open) return;
    setFilter(undefined);
    setChosen(undefined);
    navigate(n => n + 1);
  }, [options.lastSaved, origin, open, compare.length]);

  const closeView = () => {
    setOpen(false);
    setEditorOnly(false);
    setCanvasOnly(false);
    setCompare([]);
    setFilter(undefined);
  };
  const exit = useMobileHistoryLayer(options.active && open, closeView, 'lab-trajectory');
  const backToCanvas = useMobileHistoryLayer(options.active && open && panel === 'edit', () => setEditorOnly(false), 'trajectory-editor');
  const toggleEditor = () => {
    if (compact) setEditorOnly(true);
    else setCanvasOnly(value => !value);
  };

  useEffect(() => {
    if ((!open && !priorOrigin) || typeof localHistory.subscribe !== 'function') return;
    return localHistory.subscribe(change => {
      const branch = change.branch;
      if (change.type === 'trajectory' && branch) {
        const update = (item: LocalGenItem) => applyTrajectoryBranch(item, branch);
        setChosen(current => current && update(current));
        setPriorOrigin(current => current && update(current));
        setExternal(items => items.map(update));
        setCompare(items => items.map(update));
        setFilter(undefined);
        viewport.current = null;
        navigate(n => n + 1);
      }
      if (change.type === 'favorite' || change.type === 'migration-failed') return;
      loaded.current.clear();
      if (['delete', 'clear', 'move', 'purge', 'cleanup'].includes(change.type)) {
        const removed = new Set(change.completedIds ?? (change.id ? [change.id] : []));
        if (!removed.size || (selectedId && removed.has(selectedId))) setChosen(undefined);
        setPriorOrigin(previous => previous && removed.size && !removed.has(previous.id) ? previous : undefined);
        setCompare([]);
        setFilter(undefined);
        setExternal([]);
      }
      refresh(n => n + 1);
    });
  }, [open, selectedId, priorOrigin]);

  // 底部只加载最近一批图。按需取回当前轨迹中更早的版本，不扩大普通实验室的历史队列。
  useEffect(() => {
    if (!selectedId) {
      loaded.current.clear();
      return;
    }
    // 一次查询覆盖整条分支。同一棵树内的浏览、折叠和对比都不再扫描历史。
    if (loaded.current.has(selectedId) || typeof localHistory.getTrajectoryIds !== 'function') return;
    let cancelled = false;
    const load = async () => {
      const ids = await localHistory.getTrajectoryIds(selectedId);
      if (cancelled) return;
      const known = new Set(historyRef.current.map(item => item.id));
      const missing = ids.filter(id => !known.has(id));
      const extra = missing.length ? await localHistory.getItemsByIds(missing) : [];
      if (cancelled) return;
      loaded.current = new Set([selectedId, ...ids]);
      setExternal(extra);
    };
    const timer = window.setTimeout(() => {
      void load().catch(() => { if (!cancelled) notifyRef.current(t('部分历史未能载入'), 'error'); });
    }, 100);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [selectedId, revision, scope]);

  const items = useMemo(() => {
    if (!selected) return [];
    const byId = new Map<string, LocalGenItem>();
    for (const item of [...external, ...history, origin, selected]) if (item) byId.set(item.id, item);
    const ids = relatedHistoryIds(Array.from(byId.values(), trajectoryRow), selected.id);
    return ids.map(id => byId.get(id)!);
  }, [selected, external, history, origin]);
  const graph = useMemo(() => layoutTrajectory(items, collapsed), [items, collapsed]);
  const active = selectedId ? graph.byImage.get(selectedId) : undefined;
  const filtered = filter && active?.id === filter ? active : undefined;

  useEffect(() => {
    if (!active?.parent || !collapsed.size) return;
    const next = new Set(collapsed);
    for (let node: TrajectoryNode | undefined = active.parent; node; node = node.parent) next.delete(node.id);
    if (next.size !== collapsed.size) setCollapsed(next);
  }, [active, collapsed]);

  const viewItem = (item: LocalGenItem) => {
    if (graph.byImage.get(item.id)?.id !== filter) setFilter(undefined);
    if (compare.length === 1 && compare[0].id !== item.id) {
      setCompare([compare[0], item]);
      return;
    }
    setChosen(item);
    navigate(n => n + 1);
  };
  const follow = () => {
    setFilter(undefined);
    setCompare([]);
    setChosen(undefined);
    navigate(n => n + 1);
  };
  const startNew = () => {
    if (pending) return;
    if (options.fresh && priorOrigin) {
      options.onSetOrigin(priorOrigin);
      setPriorOrigin(undefined);
      follow();
      return;
    }
    if (!origin) return;
    setPriorOrigin(origin);
    setChosen(selected);
    options.onSetOrigin(null);
    setCompare([]);
    setFilter(undefined);
  };
  const reconnect = !!(selected?.trajectory?.detached && selected.trajectory.parentId);
  const canToggleBranch = !!active?.parent || reconnect;
  const toggleBranch = async () => {
    if (!selected || !canToggleBranch || pending || options.busy || options.hasQueued) return;
    setPending(true);
    try {
      await localHistory.setTrajectoryDetached(selected.id, !reconnect);
      notify(t(reconnect ? '已接回原分支' : '已断开分支'), 'success');
    } catch {
      notify(t('无法更新连线，请刷新后重试'), 'error');
    } finally {
      setPending(false);
    }
  };
  const resume = async (item: LocalGenItem, reuseMask?: boolean) => {
    if (pending || options.busy) return;
    setPending(true);
    try {
      if (await options.onContinue(item, reuseMask)) {
        follow();
        setCanvasOnly(false);
        setEditorOnly(compact);
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('无法继续此版本'), 'error');
    } finally {
      setPending(false);
    }
  };
  const toggle = () => {
    if (open) return panel === 'edit' ? backToCanvas() : exit();
    setOpen(true);
    setChosen(preview && preview.id !== origin?.id && preview.id !== stalePreview.current ? preview : undefined);
  };
  const show = useCallback((item: LocalGenItem) => {
    setOpen(true);
    setEditorOnly(false);
    setChosen(item);
    setCompare([]);
    setFilter(undefined);
    navigate(n => n + 1);
  }, []);
  return {
    scope, history, open, toggle, compact, panel, toggleEditor, mode, origin, selected, graph, active, filtered,
    viewItem, follow, resume, busy: pending || options.busy, notify, viewport, navigation,
    collapsed, setCollapsed, setFilter, compare, setCompare,
    show, startNew, fresh: options.fresh, canUndoStart: !!priorOrigin && options.fresh,
    canToggleBranch, toggleBranch, reconnect, branchBusy: pending || options.busy || options.hasQueued,
  } as const;
}

export type TrajectoryView = ReturnType<typeof useTrajectoryView>;
export const TrajectoryContext = createContext<TrajectoryView | null>(null);

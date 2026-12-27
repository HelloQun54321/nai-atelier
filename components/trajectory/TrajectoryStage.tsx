import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, CirclePlus, Crosshair, Expand, Eye, GitBranch, History, Link2, Undo2, Unlink2,
  Box, Frame, ImagePlus, Images, Maximize2, Minus, Paintbrush, Palette, PanelLeft, Plus, Scan, SlidersHorizontal,
  Sparkles, Tag, Tags, UserRound, X,
} from 'lucide-react';
import type { LocalGenItem } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import { trajectorySummary } from '../../services/trajectorySummary';
import { isTrajectoryCoverId } from '../../services/labTrajectory';
import { CARD_HEIGHT, CARD_WIDTH, zoomAt, type GraphView, type TrajectoryNode } from '../../services/trajectoryGraph';
import { SmartImage } from '../SmartImage';
import { ImageLightbox } from '../ImageLightbox';
import { HistoryImagePicker } from '../HistoryImagePicker';
import { useMobileHistoryLayer } from '../MobileUI';
import { hasExposedModalOutside } from '../useModalA11y';
import type { TrajectoryView } from './useTrajectoryView';
import './trajectory.css';
const TrajectoryCompare = React.lazy(() => import('./TrajectoryCompare'));

type Point = { x: number; y: number };

const summaryIcons = {
  start: ImagePlus, edit: Paintbrush, model: Box, character: UserRound, prompt: Tags, negative: Tag, artist: Palette,
  settings: SlidersHorizontal, size: Frame, reference: Images, mask: Scan, detached: Unlink2,
};

// 手势每帧都更新画布，提示词比较只在节点内容或语言变化后重算。
function createSummaries() {
  const cache = new WeakMap<TrajectoryNode, ReturnType<typeof trajectorySummary>>();
  return (node: TrajectoryNode) => {
    const cached = cache.get(node);
    if (cached) return cached;
    const summary = trajectorySummary(node);
    cache.set(node, summary);
    return summary;
  };
}

function Tool({ label, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" title={label} aria-label={label} {...props}>{children}</button>;
}

function useViewport(model: TrajectoryView) {
  const { scope, graph, active, selected, viewport, navigation } = model;
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<GraphView>({ x: 0, y: 0, scale: 1 });
  const [panning, setPanning] = useState(false);
  const points = useRef(new Map<number, Point>());
  const gesture = useRef<{ start: Point; moved: boolean } | null>(null);
  const initialized = useRef('');
  const autoFit = useRef(true);
  const last = useRef({ id: '', navigation: 0 });
  const id = selected?.id ?? '';
  const area = () => ({ x: size.width / 2, y: size.height / 2 - 2 });
  const moveTo = (node: TrajectoryNode, scale = view.scale) => {
    const center = area();
    setView({ scale, x: center.x - (node.x + CARD_WIDTH / 2) * scale, y: center.y - (node.y + CARD_HEIGHT / 2) * scale });
  };
  const fit = () => {
    if (!graph.width) return;
    autoFit.current = true;
    const scale = Math.max(.08, Math.min(1, (size.width - 46) / graph.width, (size.height - 124) / graph.height));
    setView({ scale, x: (size.width - graph.width * scale) / 2, y: (size.height - graph.height * scale) / 2 - 2 });
  };
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const measure = () => {
      if (!element.clientWidth || !element.clientHeight) return;
      const width = element.clientWidth, height = element.clientHeight;
      setSize(old => old.width === width && old.height === height ? old : { width, height });
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    return () => resize.disconnect();
  }, []);
  const oldSize = useRef(size);
  useLayoutEffect(() => {
    const previous = oldSize.current;
    oldSize.current = size;
    if (previous.width && previous.height && !autoFit.current) setView(v => ({
      ...v, x: v.x + (size.width - previous.width) / 2, y: v.y + (size.height - previous.height) / 2,
    }));
  }, [size]);
  useLayoutEffect(() => {
    if (!active || !size.width || !graph.visible.includes(active)) return;
    const root = graph.visible[0]?.id;
    if (initialized.current !== root) {
      initialized.current = root;
      const saved = viewport.current;
      if (saved?.scope === scope && saved.target === id && saved.width === size.width && saved.height === size.height) {
        autoFit.current = false;
        setView(saved.view);
      }
      else if (graph.width < size.width * 1.55 && graph.height < (size.height - 100) * 1.55) fit();
      else {
        autoFit.current = false;
        moveTo(active, Math.max(.5, Math.min(1, (size.height - 130) / CARD_HEIGHT)));
      }
    } else if (last.current.id !== id || last.current.navigation !== navigation) {
      const x = view.x + active.x * view.scale, y = view.y + active.y * view.scale;
      if (x < 10 || y < 50 || x + CARD_WIDTH * view.scale > size.width - 10 || y + CARD_HEIGHT * view.scale > size.height - 60) moveTo(active);
    }
    last.current = { id, navigation };
  }, [scope, id, graph, active, navigation, size]);
  useLayoutEffect(() => {
    if (size.width && autoFit.current) fit();
  }, [size, graph.width, graph.height]);
  useEffect(() => {
    if (id && size.width) viewport.current = { scope, target: id, view, ...size };
  }, [viewport, scope, id, size, view]);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      autoFit.current = false;
      const rect = element.getBoundingClientRect();
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const factor = Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * .0025);
      setView(v => zoomAt(v, point, v.scale * factor));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);
  const point = (event: React.PointerEvent) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const end = (event: React.PointerEvent) => {
    points.current.delete(event.pointerId);
    if (!points.current.size) setPanning(false);
  };
  const gestures: React.HTMLAttributes<HTMLDivElement> = {
    onPointerDown: e => {
      if (e.button !== 0) return;
      const start = point(e);
      if (!points.current.size) gesture.current = { start, moved: false };
      points.current.set(e.pointerId, start);
      if (points.current.size > 1 && gesture.current) gesture.current.moved = true;
      (e.target as Element).setPointerCapture?.(e.pointerId);
    },
    onPointerMove: e => {
      const before = points.current.get(e.pointerId);
      if (!before || !gesture.current) return;
      const next = point(e);
      if (!gesture.current.moved && Math.hypot(next.x - gesture.current.start.x, next.y - gesture.current.start.y) < 5) return;
      gesture.current.moved = true;
      autoFit.current = false;
      setPanning(true);
      const fixed = [...points.current.entries()].find(([key]) => key !== e.pointerId)?.[1];
      points.current.set(e.pointerId, next);
      if (fixed) {
        const ratio = Math.hypot(next.x - fixed.x, next.y - fixed.y) / Math.max(1, Math.hypot(before.x - fixed.x, before.y - fixed.y));
        const from = { x: (before.x + fixed.x) / 2, y: (before.y + fixed.y) / 2 };
        setView(v => {
          const z = zoomAt(v, from, v.scale * ratio);
          return { ...z, x: z.x + (next.x - before.x) / 2, y: z.y + (next.y - before.y) / 2 };
        });
      } else setView(v => ({ ...v, x: v.x + next.x - before.x, y: v.y + next.y - before.y }));
    },
    onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end,
    onClickCapture: e => {
      if (e.detail && gesture.current?.moved) { e.stopPropagation(); e.preventDefault(); }
    },
  };
  return {
    host, view, gestures, panning, size, fit,
    moveTo: (node: TrajectoryNode) => { autoFit.current = false; moveTo(node); },
    zoom: (scale: number) => { autoFit.current = false; setView(v => zoomAt(v, area(), scale)); },
  };
}

export default function TrajectoryStage({ model, stream }: { model: TrajectoryView; stream?: string | null }) {
  const language = useLanguage();
  const summarize = React.useMemo(createSummaries, [language, t('生成起点')]);
  const { selected, graph, active, origin, busy, viewItem, collapsed, setCollapsed, compare } = model;
  const { host, view, gestures, panning, size, fit, moveTo, zoom } = useViewport(model);
  const [picker, setPicker] = useState(false);
  const picked = useRef<LocalGenItem | null>(null);
  const closePicker = useMobileHistoryLayer(picker, () => {
    setPicker(false);
    if (picked.current) viewItem(picked.current);
    picked.current = null;
  }, 'trajectory-picker');
  const [maskId, setMaskId] = useState<string>();
  const canReuseMask = (model.mode === 'inpaint' || model.mode === 'outpaint')
    && selected?.edit?.operation === model.mode && selected.edit.maskAvailable;
  useEffect(() => { setMaskId(undefined); }, [selected?.id, model.mode]);
  useEffect(() => {
    if (compare.length !== 1) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key !== 'Escape' || hasExposedModalOutside(null)) return;
      e.preventDefault();
      model.setCompare([]);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [compare.length, model.setCompare]);
  const [large, setLarge] = useState<LocalGenItem | string>();
  const largeItem = typeof large === 'string' ? undefined : large;
  const originNode = origin && graph.byImage.get(origin.id);
  const browsing = selected && origin?.id !== selected.id;
  const originNumber = originNode && origin ? originNode.items.findIndex(item => item.id === origin.id) + 1 : 0;
  const originLabel = originNode ? 'V' + originNode.version + (originNode.items.length > 1 ? ' · ' + originNumber + '/' + originNode.items.length : '') : '';
  const newLabel = model.canUndoStart ? t('撤销新起点') : t('新起点');
  const visible = graph.visible.filter(n =>
    n.x * view.scale + view.x < size.width + 240 && (n.x + CARD_WIDTH) * view.scale + view.x > -240 &&
    n.y * view.scale + view.y < size.height + 240 && (n.y + CARD_HEIGHT) * view.scale + view.y > -240);
  const targets = new Set(visible);
  const toggleNode = (node: TrajectoryNode) => {
    if (!collapsed.has(node.id)) {
      for (let cursor = active?.parent; cursor; cursor = cursor.parent) {
        if (cursor === node) {
          if (compare.length === 1) return;
          viewItem(node.items[node.items.length - 1]);
          break;
        }
      }
    }
    const next = new Set(collapsed);
    if (next.has(node.id)) next.delete(node.id); else next.add(node.id);
    setCollapsed(next);
  };
  return (
    <section className="trajectory-stage atelier-dot-surface" aria-label={t('创作轨迹画布')}>
      <div ref={host} className="trajectory-viewport" data-panning={panning} {...gestures}>
        <div className="trajectory-scene" style={{ transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')' }}>
          <svg aria-hidden="true" className="trajectory-lines" width="1" height="1">
            {graph.visible.map(node => {
              const from = node.parent;
              if (!from || (!targets.has(from) && !targets.has(node))) return null;
              const x = from.x + CARD_WIDTH, y = from.y + CARD_HEIGHT / 2, end = node.y + CARD_HEIGHT / 2;
              const mid = (x + node.x) / 2;
              return <path key={node.id} data-active={active === node} d={'M' + x + ',' + y + ' C' + mid + ',' + y + ' ' + mid + ',' + end + ' ' + node.x + ',' + end} />;
            })}
          </svg>
          {visible.map(node => {
            const item = active === node && selected ? selected : originNode === node && origin ? origin : node.items[node.items.length - 1];
            const label = 'V' + node.version;
            const isPin = compare[0]?.id === item.id;
            const summary = summarize(node);
            const Icon = summaryIcons[summary.kind];
            const status = origin?.id === item.id ? t('生成起点') : active === node ? t('浏览') : '';
            return <article key={node.id} className="trajectory-node" data-origin={originNode === node} data-active={active === node}
              style={{ left: node.x, top: node.y, width: CARD_WIDTH, height: CARD_HEIGHT }}>
              <button type="button" className="trajectory-node-main" aria-label={[label, status, summary.detail].filter(Boolean).join(' · ')}
                title={summary.detail}
                aria-pressed={active === node} onClick={() => viewItem(item)} onDoubleClick={() => setLarge(item)}>
                <span className="trajectory-node-top"><b>{label}</b>
                  {isPin && <strong>A</strong>}
                  {item.trajectory?.assistant && <Sparkles aria-label={t('助手生成')} />}
                  {origin?.id === item.id
                    ? <span className="trajectory-badge" data-current="true"><GitBranch />{t('生成起点')}</span>
                    : active === node && <span className="trajectory-badge"><Eye />{t('浏览')}</span>}
                </span>
                <SmartImage src={item.imageUrl} thumbnailVariant="thumb-960" alt="" className="trajectory-photo" />
                <span className="trajectory-caption"><Icon aria-hidden="true" /><span>{summary.label}</span>
                  {summary.more > 0 && <b>+{summary.more}</b>}
                </span>
              </button>
              {node.items.length > 1 && <button type="button" className="trajectory-stack" aria-label={t('查看 {0} 的 {1} 张图', [label, node.items.length])}
                onClick={() => { viewItem(item); model.setFilter(node.id); }}><Images />{node.items.length}</button>}
              {node.children.length > 0 && <Tool className="trajectory-collapse" label={t(collapsed.has(node.id) ? '展开分支' : '折叠分支') + ' ' + label}
                aria-expanded={!collapsed.has(node.id)} onClick={() => toggleNode(node)}>
                {collapsed.has(node.id) ? <><ChevronRight />{node.hiddenCount}</> : <ChevronLeft />}
              </Tool>}
            </article>;
          })}
        </div>
      </div>
      <div className="trajectory-toolbar">
        <div className="trajectory-tools">
          <Tool label={t('编辑区')} className="trajectory-editor-toggle" aria-pressed={model.panel === 'split'} onClick={model.toggleEditor}>
            <PanelLeft /><span className="lg:hidden">{t('编辑')}</span>
          </Tool>
          <Tool label={t('选择历史图片')} onClick={() => setPicker(true)}><History /></Tool>
          {origin && <Tool label={t('定位生成起点')} className="trajectory-locate" data-browsing={!!browsing}
            onClick={() => { model.follow(); if (originNode) moveTo(originNode); }}>
            <Crosshair />{browsing && <span>{originLabel || t('生成起点')}</span>}
          </Tool>}
          {(origin || model.fresh) && <Tool label={newLabel} className="trajectory-start" aria-pressed={model.fresh}
            disabled={!origin && !model.canUndoStart} onClick={model.startNew}>
            {model.canUndoStart ? <Undo2 /> : <CirclePlus />}<span>{model.canUndoStart ? t('撤销') : t('新起点')}</span>
          </Tool>}
        </div>
        {selected && <div className="trajectory-tools">
          <Tool label={t('缩小')} onClick={() => zoom(view.scale / 1.2)}><Minus /></Tool>
          <Tool label={t('原始大小')} className="trajectory-percent" onClick={() => zoom(1)}>{Math.round(view.scale * 100)}%</Tool>
          <Tool label={t('放大')} onClick={() => zoom(view.scale * 1.2)}><Plus /></Tool>
          <Tool label={t('适应画布')} onClick={fit}><Expand /></Tool>
        </div>}
      </div>
      {!selected && !stream && <div className="trajectory-empty">
        <GitBranch />
        <button type="button" onClick={() => setPicker(true)}><ImagePlus />{t('从历史选择')}</button>
      </div>}
      {stream && <button type="button" className="trajectory-stream" onClick={() => setLarge(stream)}>
        <img src={stream} alt={t('生成预览')} />
      </button>}
      {selected && <div className="trajectory-bottom">
        <div className="trajectory-tools">
          {compare.length === 1 ? <>
            <b>A</b><span>{t('选择另一张')}</span>
            <Tool label={t('从历史选择')} onClick={() => setPicker(true)}><History /></Tool>
            <Tool label={t('取消对比')} onClick={() => model.setCompare([])}><X /></Tool>
          </> : <>
            <Tool label={t('查看大图')} onClick={() => setLarge(selected)}><Maximize2 /></Tool>
            <Tool label={t('对比')} onClick={() => model.setCompare([selected])}><Images /><span>{t('对比')}</span></Tool>
            {model.canToggleBranch && <Tool label={t(model.reconnect ? '接回原分支' : '断开分支')}
              className="trajectory-link" aria-pressed={model.reconnect} disabled={model.branchBusy} onClick={() => void model.toggleBranch()}>
              {model.reconnect ? <Link2 /> : <Unlink2 />}<span>{t(model.reconnect ? '接回' : '断开')}</span>
            </Tool>}
            {canReuseMask && <Tool label={t('复用原蒙版')} disabled={busy} aria-pressed={maskId === selected.id}
              onClick={() => setMaskId(maskId === selected.id ? undefined : selected.id)}><Scan /></Tool>}
            <Tool label={t('从这里继续')} disabled={busy} className="trajectory-primary" onClick={() => void model.resume(selected, !!canReuseMask && maskId === selected.id)}>
              <GitBranch />{t('从这里继续')}
            </Tool>
          </>}
        </div>
      </div>}
      {compare.length === 2 && <React.Suspense fallback={null}>
        <TrajectoryCompare items={compare} onClose={() => model.setCompare([])} busy={busy} onContinue={item => void model.resume(item)} />
      </React.Suspense>}
      {picker && <HistoryImagePicker open onClose={closePicker} onSelect={item => { picked.current = item; closePicker(); }} allowImportParams={false} />}
      {large && <ImageLightbox src={typeof large === 'string' ? large : large.imageUrl} onClose={() => setLarge(undefined)} notify={model.notify}
        generationData={largeItem && { prompt: largeItem.prompt, negativePrompt: largeItem.negativePrompt, params: largeItem.params }}
        favorite={largeItem && (isTrajectoryCoverId(largeItem.id)
          ? { imageUrl: largeItem.imageUrl, sourceType: 'chain', sourceId: model.scope, prompt: largeItem.prompt, negativePrompt: largeItem.negativePrompt, params: largeItem.params }
          : { imageUrl: largeItem.imageUrl, sourceType: 'history', sourceId: largeItem.id })} />}
    </section>
  );
}

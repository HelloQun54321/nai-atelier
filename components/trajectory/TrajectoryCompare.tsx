import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Columns2, GitBranch, Hand, Images, Minus, MoveHorizontal, Plus, X } from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { LocalGenItem } from '../../types';
import { trajectoryDiff } from '../../services/trajectoryDiff';
import { ImagePreviewPortal } from '../ImagePreviewPortal';
import { OriginalImage } from '../SmartImage';
import { useMobileHistoryLayer } from '../MobileUI';
import { isTopmostModal, useModalA11y } from '../useModalA11y';
import './trajectory.css';

interface CompareProps {
  items: LocalGenItem[];
  onClose: () => void;
  onContinue?: (item: LocalGenItem) => void;
  onViewTrajectory?: (item: LocalGenItem) => void;
  busy?: boolean;
}

export default function TrajectoryCompare({ items, onClose, onContinue, onViewTrajectory, busy }: CompareProps) {
  const language = useLanguage();
  const dialog = useModalA11y<HTMLDivElement>(true);
  const pendingItem = React.useRef<LocalGenItem | null>(null);
  const close = useMobileHistoryLayer(true, () => {
    const item = pendingItem.current;
    pendingItem.current = null;
    onClose();
    if (item) (onContinue ?? onViewTrajectory)?.(item);
  }, 'trajectory-compare');
  const [mode, setMode] = useState<'pair' | 'swipe' | 'hold'>('pair');
  const [held, setHeld] = useState(false);
  const [split, setSplit] = useState(50);
  const [full, setFull] = useState(false);
  const [photosOnly, setPhotosOnly] = useState(false);
  const [a, b] = items;
  const groups = useMemo(() => {
    const sections = new Map<string, ReturnType<typeof trajectoryDiff>>();
    for (const entry of trajectoryDiff(a, b, full)) {
      const list = sections.get(entry.section) ?? [];
      list.push(entry);
      sections.set(entry.section, list);
    }
    return [...sections];
  }, [a, b, full, language]);
  const seed = a.params.seed == null || b.params.seed == null ? '' : a.params.seed === b.params.seed ? '相同 Seed' : '不同 Seed';
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isTopmostModal(dialog.current) || event.key !== 'Escape') return;
      event.preventDefault();
      if (photosOnly) setPhotosOnly(false);
      else close();
    };
    const release = () => setHeld(false);
    window.addEventListener('keydown', key);
    window.addEventListener('blur', release);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('blur', release); };
  }, [dialog, close, photosOnly]);

  const image = (item: LocalGenItem, label: string) =>
    <OriginalImage className="trajectory-original" src={item.imageUrl} alt={label} draggable={false} />;
  return <ImagePreviewPortal>
    <div className="trajectory-backdrop fixed inset-0 z-[1900] grid place-items-center" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={t('图片对比')}
        className="trajectory-compare trajectory-stage atelier-dot-surface" data-photos={photosOnly}>
        <div className="trajectory-compare-top">
          <div className="trajectory-tools">
            {([['pair', Columns2, '并排'], ['swipe', MoveHorizontal, '滑动'], ['hold', Hand, '按住切换']] as const).map(([key, Icon, title]) =>
              <button key={key} type="button" aria-label={t(title)} title={t(title)} aria-pressed={mode === key} onClick={() => { setMode(key); setHeld(false); }}>
                <Icon /><span>{t(title)}</span>
              </button>)}
          </div>
          {seed && <span className="trajectory-seed">{t(seed)}</span>}
          <div className="trajectory-tools">
            <button type="button" aria-pressed={photosOnly} title={t('只看图片')} aria-label={t('只看图片')} onClick={() => setPhotosOnly(!photosOnly)}><Images /></button>
            <button type="button" title={t('关闭对比')} aria-label={t('关闭对比')} onClick={close}><X /></button>
          </div>
        </div>
        <section className="trajectory-pictures">
          <div className="trajectory-images" data-mode={mode}>
            {mode === 'pair' && <>{image(a, 'A')}{image(b, 'B')}</>}
            {mode === 'swipe' && <>
              {image(b, 'B')}
              <div className="trajectory-reveal" style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}>{image(a, 'A')}</div>
              <div className="trajectory-divider" style={{ left: split + '%' }}><MoveHorizontal /></div>
              <input type="range" min="0" max="100" aria-label={t('对比分界')} value={split} onChange={e => setSplit(Number(e.target.value))} />
            </>}
            {mode === 'hold' && <button type="button" className="trajectory-hold" aria-label={t('按住切换')} aria-pressed={held}
              onPointerDown={e => { e.currentTarget.setPointerCapture?.(e.pointerId); setHeld(true); }}
              onLostPointerCapture={() => setHeld(false)} onPointerCancel={() => setHeld(false)}
              onPointerUp={() => setHeld(false)} onBlur={() => setHeld(false)}
              onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setHeld(true); } }}
              onKeyUp={() => setHeld(false)}>
              <span style={{ opacity: held ? 0 : 1 }}>{image(a, 'A')}</span>
              <span style={{ opacity: held ? 1 : 0 }}>{image(b, 'B')}</span>
            </button>}
          </div>
          <div className="trajectory-compare-actions">
            {items.map((item, i) => <div key={item.id} data-active={mode === 'hold' && i === Number(held)}>
              <b>{i ? 'B' : 'A'}</b>
              {(onContinue || onViewTrajectory) && <button type="button" disabled={busy} onClick={() => { pendingItem.current = item; close(); }}
                aria-label={t(onContinue ? '从 {0} 继续' : '查看 {0} 的创作轨迹', [i ? 'B' : 'A'])}>
                <GitBranch />{t(onContinue ? '继续' : '轨迹')}
              </button>}
            </div>)}
          </div>
        </section>
        {!photosOnly && <aside className="trajectory-diff">
          <div className="trajectory-diff-header">
            <div className="trajectory-tools">
              <button type="button" aria-pressed={!full} onClick={() => setFull(false)}>{t('仅看变化')}</button>
              <button type="button" aria-pressed={full} onClick={() => setFull(true)}>{t('完整参数')}</button>
            </div>
            {seed && <span>{t(seed)}</span>}
          </div>
          <div className="trajectory-diff-body">
            {!groups.length && <div className="trajectory-no-diff">{t('已记录的参数相同')}</div>}
            {groups.map(([section, entries]) => <section key={section}>
              <h3>{section}</h3>
              {entries.map(({ label, before, after, kind }, i) =>
                <div key={i} className="trajectory-diff-row" data-kind={kind}>
                  {label && <div className="trajectory-diff-label">
                    {kind === 'added' ? <Plus aria-label={t('新增')} /> : kind === 'removed' ? <Minus aria-label={t('删除')} />
                      : kind === 'changed' ? <ArrowLeftRight aria-label={t('变化')} /> : null}
                    {label}
                  </div>}
                  <div className="trajectory-values">
                    <span><b>A</b>{before || '—'}</span>
                    <span><b>B</b>{after || '—'}</span>
                  </div>
                </div>)}
            </section>)}
          </div>
        </aside>}
      </div>
    </div>
  </ImagePreviewPortal>;
}

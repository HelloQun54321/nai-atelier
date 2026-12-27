import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Globe, Image, Images, Lock, Mountain, SlidersHorizontal, UserRound, type LucideIcon } from 'lucide-react';
import { t } from '../services/i18n';

const sectionIcons: Record<string, LucideIcon> = {
  global: Globe, style: Globe, character: UserRound, reference: Images,
  canvas: Image, scene: Mountain, params: SlidersHorizontal,
};

const scrollAreas = (anchor: HTMLElement | null, nav: HTMLElement | null) => {
  const host = (anchor || nav)?.closest<HTMLElement>('.chain-editor-workspace');
  if (host) {
    return [
      host.querySelector<HTMLElement>('.chain-editor-body'),
      host.querySelector<HTMLElement>('.chain-editor-main'),
    ];
  }
  const body = (nav?.nextElementSibling || anchor?.nextElementSibling) as HTMLElement | null;
  return [body, body?.querySelector<HTMLElement>('.chain-editor-main')];
};

/** 四模式共用分区；桌面合并进顶栏与模式下拉同行，窄屏/手机时自动回落为独立分区栏并保留各分区滚动位置。 */
export const LabEditorTabs = <T extends string,>({ value, options, onChange, lockedKeys }: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  lockedKeys?: ReadonlySet<T>;
}) => {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const positions = useRef<Partial<Record<T, [number, number]>>>({});
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const host = anchor?.closest<HTMLElement>('.chain-editor-workspace');
    const header = host?.querySelector<HTMLElement>('.chain-editor-header');
    if (!host || !header) {
      setHeaderSlot(null);
      return;
    }
    const syncSlot = () => {
      const slot = header.querySelector<HTMLElement>('.lab-header-tabs-slot');
      setHeaderSlot(previous => (previous === slot ? previous : slot));
      if (slot) host.dataset.labTabsInline = 'true';
      else delete host.dataset.labTabsInline;
    };
    syncSlot();
    const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(syncSlot);
    observer?.observe(header, { childList: true, subtree: true });
    return () => {
      observer?.disconnect();
      delete host.dataset.labTabsInline;
    };
  }, []);

  useLayoutEffect(() => {
    const saved = positions.current[value] || [0, 0];
    scrollAreas(anchorRef.current, navRef.current).forEach((area, index) => { if (area) area.scrollTop = saved[index]; });
  }, [value]);

  const select = (next: T) => {
    if (next === value) return;
    const [body, main] = scrollAreas(anchorRef.current, navRef.current);
    positions.current[value] = [body?.scrollTop || 0, main?.scrollTop || 0];
    onChange(next);
  };

  const inlineInHeader = Boolean(headerSlot);
  const navNode = (
    <nav
      ref={navRef}
      role="tablist"
      aria-label={t('编辑分区')}
      data-inline-header={inlineInHeader ? 'true' : undefined}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      className={inlineInHeader
        ? 'workspace-mode-tabs workspace-mode-tabs--inline grid w-full min-w-0 items-center gap-1'
        : 'workspace-mode-tabs relative z-30 grid min-w-0 flex-none items-center'}
    >
      {options.map(([key, label], index) => {
        const Icon = sectionIcons[key];
        const locked = lockedKeys?.has(key);
        return (
          <button
            key={key}
            type="button"
            role="tab"
            data-appearance="control"
            data-control-size={inlineInHeader ? undefined : 'custom'}
            aria-selected={value === key}
            title={t(label)}
            tabIndex={value === key ? 0 : -1}
            onClick={() => select(key)}
            onKeyDown={event => {
              const next = event.key === 'ArrowRight' ? (index + 1) % options.length : event.key === 'ArrowLeft' ? (index + options.length - 1) % options.length : event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : -1;
              if (next < 0) return;
              event.preventDefault();
              select(options[next][0]);
              navRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
            }}
            className={inlineInHeader
              ? `relative inline-flex h-[30px] min-w-0 w-full items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 text-[13px] transition focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-indigo-500 ${value === key ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200' : 'font-medium text-gray-600 hover:bg-gray-100/90 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800/80 dark:hover:text-white'}`
              : `relative inline-flex min-w-0 items-center justify-center gap-1 rounded-lg border text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-indigo-500 ${value === key ? 'border-indigo-200/80 bg-indigo-50/70 font-semibold text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300' : 'border-transparent font-medium text-gray-600 hover:text-indigo-700 dark:text-gray-300 dark:hover:text-indigo-300'}`}
          >
            {!inlineInHeader && !locked && Icon && <Icon className="lab-tab-icon size-3.5 shrink-0" aria-hidden="true" />}
            {locked && <Lock className="size-3 shrink-0 text-amber-500 lg:order-last dark:text-amber-400" aria-hidden="true" />}
            <span className="truncate">{t(label)}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      <span ref={anchorRef} hidden aria-hidden="true" />
      {inlineInHeader && headerSlot ? createPortal(navNode, headerSlot) : navNode}
    </>
  );
};

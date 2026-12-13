import { t, useLanguage } from '../services/i18n';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Expand, Image as ImageIcon, Paintbrush, Sparkles } from 'lucide-react';
import { GenerationMode } from '../types';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { MobileBottomSheet } from './MobileUI';

const GENERATION_MODES: { mode: GenerationMode; label: string; Icon: React.ElementType }[] = [
  { mode: 'text-to-image', label: '文生图', Icon: Sparkles },
  { mode: 'image-to-image', label: '图生图', Icon: ImageIcon },
  { mode: 'inpaint', label: '局部重绘', Icon: Paintbrush },
  { mode: 'outpaint', label: '扩图', Icon: Expand },
];

interface GenerationModeNavProps {
  activeMode: GenerationMode;
  onSelect: (mode: GenerationMode) => void | Promise<void>;
  /** 生成进行中禁用模式切换：native disabled 拦截点击，另加视觉降级。 */
  disabled?: boolean;
}

export const GenerationModeNav: React.FC<GenerationModeNavProps> = ({ activeMode, onSelect, disabled = false }) => {
  useLanguage();
  const modes = GENERATION_MODES;
  const active = modes.find(item => item.mode === activeMode) ?? modes[0];
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches);
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 8, top: 48 });

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [isMobile, disabled]);

  useLayoutEffect(() => {
    if (!open || isMobile) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const menuWidth = 164;
      const maxLeft = Math.max(8, window.innerWidth - menuWidth - 8);
      setMenuPos({
        left: Math.max(8, Math.min(rect.left, maxLeft)),
        top: rect.bottom + 6,
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!open || isMobile) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, isMobile]);

  const handleSelectMode = (mode: GenerationMode) => {
    setOpen(false);
    if (!disabled) void onSelect(mode);
  };

  // 手机：当前模式做成导航标题（左对齐、无胶囊底），点开底部面板切换。
  if (isMobile) {
    return <>
      <nav className="generation-mode-nav flex min-w-0 justify-start" aria-label={t('生成模式')} data-mode-chrome="compact">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-current="page"
          onClick={() => { if (!disabled) setOpen(true); }}
          className="mobile-touch inline-flex min-h-11 min-w-0 max-w-full items-center gap-0.5 rounded-lg px-1 py-1 text-base font-semibold tracking-tight text-gray-900 disabled:cursor-not-allowed disabled:opacity-50 dark:text-white"
        >
          <span className="min-w-0 truncate">{t(active.label)}</span>
          <ChevronDown className="h-3.5 w-3.5 flex-none text-gray-400 dark:text-gray-500" aria-hidden="true" />
        </button>
      </nav>
      <ImagePreviewPortal>
        <MobileBottomSheet open={open} title={t('生成模式')} onClose={() => setOpen(false)}>
          <div role="listbox" aria-label={t('生成模式')} className="space-y-1">
            {modes.map(({ mode, label }) => {
              const selected = activeMode === mode;
              return <button
                key={mode}
                type="button"
                role="option"
                data-value={mode}
                aria-selected={selected}
                disabled={disabled}
                onClick={() => handleSelectMode(mode)}
                className={`mobile-touch flex min-h-11 w-full items-center rounded-lg px-3 py-2 text-left text-sm font-bold ${selected ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'} ${disabled ? 'opacity-50' : ''}`}
              >{t(label)}</button>;
            })}
          </div>
        </MobileBottomSheet>
      </ImagePreviewPortal>
    </>;
  }

  // 桌面：默认文生图走中性克制下拉胶囊，切到编辑三模式时轻染主题色提醒当前非默认模式。
  const isDefaultMode = active.mode === 'text-to-image';
  const ActiveIcon = active.Icon;
  return <>
    <nav className="generation-mode-nav flex flex-none items-center" aria-label={t('生成模式')} data-mode-chrome="dropdown">
      <button
        ref={triggerRef}
        type="button"
        data-appearance="control"
        data-tone="neutral"
        data-mode-variant={isDefaultMode ? 'default' : 'edit'}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-current="page"
        onClick={() => { if (!disabled) setOpen(value => !value); }}
        className={`mobile-touch inline-flex h-[34px] flex-none items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 ${
          isDefaultMode
            ? 'border-gray-200/90 bg-white text-gray-800 shadow-2xs hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700/80 dark:bg-gray-800/80 dark:text-gray-100 dark:hover:border-gray-600 dark:hover:bg-gray-800'
            : 'border-indigo-200/90 bg-indigo-50/90 text-indigo-700 shadow-2xs hover:border-indigo-300 hover:bg-indigo-100/80 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:border-indigo-400/50 dark:hover:bg-indigo-500/20'
        }`}
      >
        <ActiveIcon className={`h-3.5 w-3.5 shrink-0 ${isDefaultMode ? 'text-gray-500 dark:text-gray-400' : 'text-indigo-600 dark:text-indigo-300'}`} aria-hidden="true" />
        <span>{t(active.label)}</span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
    </nav>
    {open && (
      <ImagePreviewPortal>
        <div
          ref={menuRef}
          role="menu"
          aria-label={t('生成模式')}
          style={{ left: menuPos.left, top: menuPos.top }}
          className="appearance-panel fixed z-[1400] min-w-[152px] rounded-xl border border-gray-200/90 bg-white/95 p-1 shadow-xl backdrop-blur-md dark:border-gray-700/90 dark:bg-gray-900/95"
        >
          {modes.map(({ mode, label, Icon }) => {
            const selected = activeMode === mode;
            return (
              <button
                key={mode}
                type="button"
                role="menuitemradio"
                data-value={mode}
                aria-checked={selected}
                disabled={disabled}
                onClick={() => handleSelectMode(mode)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                  selected
                    ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${selected ? 'text-indigo-600 dark:text-indigo-400' : 'opacity-70'}`} aria-hidden="true" />
                <span className="flex-1 whitespace-nowrap">{t(label)}</span>
                {selected && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </ImagePreviewPortal>
    )}
  </>;
};

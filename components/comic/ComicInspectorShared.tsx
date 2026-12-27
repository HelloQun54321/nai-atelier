import { GenerationOptionsPopover } from '../GenerationOptions';
import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { ChevronRight, Layers, MapPin, MessageCircle, Palette, Plus, Search, User, UserPlus, type LucideIcon } from 'lucide-react';
import { t } from '../../services/i18n';
import type { CharacterDictionaryEntry } from '../../services/tagDictionary';
import type {
  ComicAnchor,
  ComicAnchorKind,
  ComicBubbleShape,
  ComicV5ModelId,
} from '../../services/comic/comicTypes';
import type { PromptChain } from '../../types';
import { InlineSpinner, TOOLBAR_CONTROL_CLASS } from '../DesignSystem';
import { TagAutocompleteTextarea } from '../TagAutocompleteTextarea';
import { PromptCopyButton } from '../chain/PresetSourceBadges';
import type { PromptTidyOptions } from '../PromptTidyActions';

export type ComicInspectorTab = 'style' | 'panel' | 'layers';

export const POSITIVE_LIBRARY_FIELD = { negative: false } as const;
export const NEGATIVE_LIBRARY_FIELD = { negative: true } as const;

export const ANCHOR_META: Record<ComicAnchorKind, {
  label: string;
  icon: LucideIcon;
  pinClass: string;
  iconClass: string;
}> = {
  character: { label: '角色定位', icon: User, pinClass: 'bg-blue-600', iconClass: 'text-blue-600 dark:text-blue-400' },
  scene: { label: '场景定位', icon: MapPin, pinClass: 'bg-emerald-600', iconClass: 'text-emerald-600 dark:text-emerald-400' },
  bubble: { label: '气泡定位', icon: MessageCircle, pinClass: 'bg-amber-600', iconClass: 'text-amber-600 dark:text-amber-400' },
  inset: { label: '叠框特写', icon: Layers, pinClass: 'bg-purple-600', iconClass: 'text-purple-600 dark:text-purple-400' },
};

/** 画布定位点上的文字说明：气泡优先台词，其余优先自定义标签，空值回退到类型名与序号。 */
export const getComicAnchorCanvasCaption = (
  anchor: ComicAnchor,
  index: number,
  t: (text: string) => string,
): string => {
  if (anchor.kind === 'bubble') {
    return anchor.bubbleText?.trim() || t('空泡');
  }
  return anchor.label?.trim() || `${t(ANCHOR_META[anchor.kind].label)} ${index}`;
};

export const CORE_BUBBLE_SHAPE_IDS: ReadonlyArray<ComicBubbleShape> = ['soft', 'oval', 'shout', 'thought'];

export const shortModelLabel = (id: ComicV5ModelId): string => {
  if (id === 'nai-diffusion-5-full-medium') return 'Medium (14步)';
  if (id === 'nai-diffusion-5-curated') return 'Curated';
  return 'High';
};

export const COMIC_FIELD_LABEL_CLASS = 'text-meta font-semibold text-gray-500 dark:text-gray-400';

/** 统一控件属性：挂上即由主题材质接管圆角、高度、过渡与激活态。 */
export const COMIC_CONTROL_PROPS = { 'data-appearance': 'control', 'data-tone': 'neutral' } as const;

/** 统一轻激活态属性：仅在激活时挂 data-active，由 themeDetails.css 映射主题强调色。 */
export const COMIC_ACTIVE_CONTROL_PROPS = { ...COMIC_CONTROL_PROPS, 'data-active': 'true' } as const;

/** 色块（含原生取色框）统一高对比外框：亮/暗、玻璃与磨砂主题下纯白/纯黑都不融进面板背景。 */
export const COMIC_SWATCH_SURFACE_CLASS = 'border border-gray-400/90 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.28)] dark:border-white/50 dark:shadow-[inset_0_0_0_1px_rgba(0,0,0,0.35)]';

/** 统一轻激活态类名：主题变量柔透底 + 细描边 + 强调文字，替代手拼 indigo 与 ring 堆叠。 */
export const COMIC_ACTIVE_CONTROL_CLASS = 'border-[color-mix(in_srgb,var(--nai-accent)_36%,transparent)] bg-[color-mix(in_srgb,var(--nai-accent)_12%,transparent)] text-indigo-700 ring-1 ring-inset ring-[color-mix(in_srgb,var(--nai-accent)_36%,transparent)] dark:text-indigo-300';

const COMIC_PROMPT_POPUP_STYLE_ID = 'comic-prompt-completion-popup-max-height';
const COMIC_PROMPT_POPUP_STYLE = 'body:has([data-comic-prompt-field] textarea[aria-expanded="true"]) > [role="listbox"] { max-height: min(180px, 45dvh) !important; }';

/** 递归判断节点中是否存在实际可渲染内容，避免空数组或 [false, false] 撑出空分区底部留白。 */
const hasRenderableChildren = (node: React.ReactNode): boolean => {
  if (node === null || node === undefined || typeof node === 'boolean' || node === '') return false;
  if (Array.isArray(node)) return node.some(hasRenderableChildren);
  if (React.isValidElement<{ children?: React.ReactNode }>(node) && node.type === React.Fragment) {
    return hasRenderableChildren(node.props.children);
  }
  return true;
};

export interface ComicInspectorSectionProps {
  title?: React.ReactNode;
  /** 标题左侧自定义内容（如可编辑名称输入框）；传了 titleSlot 时忽略 title。 */
  titleSlot?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  bodyClassName?: string;
  children?: React.ReactNode;
}

/** 漫画检查器统一分区容器（规格 §1.4）。 */
export const ComicInspectorSection: React.FC<ComicInspectorSectionProps> = ({
  title,
  titleSlot,
  meta,
  actions,
  collapsible = false,
  defaultCollapsed = false,
  open: controlledOpen,
  onOpenChange,
  className = '',
  bodyClassName = '',
  children,
}) => {
  const isControlled = controlledOpen !== undefined;
  const [innerOpen, setInnerOpen] = useState(!defaultCollapsed);
  // 受控展开态变化时同步内部态，避免受控切回非受控时回退到陈旧的初始值
  useEffect(() => {
    if (isControlled) setInnerOpen(controlledOpen);
  }, [isControlled, controlledOpen]);
  const isOpen = collapsible ? (isControlled ? controlledOpen : innerOpen) : true;
  const hasBody = hasRenderableChildren(children);
  const toggle = () => {
    if (!collapsible) return;
    const next = !isOpen;
    if (!isControlled) setInnerOpen(next);
    onOpenChange?.(next);
  };

  return (
    <section className={`border-b border-gray-200/60 last:border-b-0 dark:border-gray-800/60 ${className}`}>
      <div
        className={`flex items-center gap-2 px-3.5 ${collapsible ? 'min-h-9 cursor-pointer select-none py-1.5 hover:bg-gray-50/70 dark:hover:bg-gray-800/30' : hasBody ? 'pt-3 pb-1.5' : 'py-2.5'}`}
        onClick={collapsible ? event => {
          if ((event.target as HTMLElement).closest('button, input, select, a, [data-section-action]')) return;
          toggle();
        } : undefined}
      >
        {collapsible ? (
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={toggle}
            className="flex min-w-0 flex-1 self-stretch items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--nai-accent)]"
          >
            <span className="truncate text-xs font-bold text-gray-800 dark:text-gray-100">{title}</span>
            {meta !== undefined && meta !== null && (
              <span className="flex-none text-micro tabular-nums text-gray-400">{meta}</span>
            )}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {titleSlot ?? <span className="truncate text-xs font-bold text-gray-800 dark:text-gray-100">{title}</span>}
            {meta !== undefined && meta !== null && (
              <span className="flex-none text-micro tabular-nums text-gray-400">{meta}</span>
            )}
          </div>
        )}
        {actions && (
          <div data-section-action className="ml-auto flex flex-none items-center gap-0.5">
            {actions}
          </div>
        )}
        {collapsible && (
          <ChevronRight
            aria-hidden="true"
            className={`h-3.5 w-3.5 flex-none text-gray-400 transition-transform ${actions ? '' : 'ml-auto'} ${isOpen ? 'rotate-90' : ''}`}
          />
        )}
      </div>
      {isOpen && hasBody && (
        <div className={`space-y-2.5 px-3.5 pb-3.5 ${bodyClassName}`}>
          {children}
        </div>
      )}
    </section>
  );
};

export interface ComicMiniIconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  label: string;
  /** 悬停提示；缺省与 label 相同。 */
  title?: string;
  danger?: boolean;
  active?: boolean;
  /** md 为 28px，sm 为 24px。 */
  size?: 'sm' | 'md';
}

/** 漫画检查器 28px（sm 24px）迷你图标按钮（规格 §1.4）。 */
export const ComicMiniIconButton = forwardRef<HTMLButtonElement, ComicMiniIconButtonProps>(({
  label,
  title,
  danger = false,
  active = false,
  size = 'md',
  className = '',
  children,
  ...props
}, ref) => (
  <button
    ref={ref}
    type="button"
    data-appearance="control"
    data-tone="neutral"
    data-control-kind="icon"
    data-control-size="compact"
    data-active={active || undefined}
    aria-label={label}
    title={title ?? label}
    className={`inline-flex ${size === 'sm' ? 'h-6 w-6' : 'h-7 w-7'} flex-none items-center justify-center rounded-[min(var(--workspace-control-radius,0.5rem),0.5rem)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nai-accent)] disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0 ${
      active
        ? COMIC_ACTIVE_CONTROL_CLASS
        : danger
          ? 'text-gray-400 hover:bg-gray-100 hover:text-red-600 dark:hover:bg-gray-800 dark:hover:text-red-400'
          : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200'
    } ${className}`}
    {...props}
  >
    {children}
  </button>
));
ComicMiniIconButton.displayName = 'ComicMiniIconButton';

export interface ComicGenerateBarProps {
  generationOptions?: React.ReactNode;
  /** 主按钮文案：「生成」或「重新生成」 */
  primaryLabel: string;
  requestCount?: number;
  /** 主按钮图标（可选） */
  primaryIcon?: React.ReactNode;
  /** 预估费用；为 0 或未传时不显示费用徽标 */
  cost?: number;
  /** 自定义费用文案（仅在 cost > 0 时显示） */
  costLabel?: string;
  /** 是否正在生成中 */
  generating?: boolean;
  /** 生成中时主按钮内显示的阶段进度文字 */
  progressText?: string;
  /** 主按钮禁用态（非生成中时生效） */
  disabled?: boolean;
  /** 主按钮点击回调 */
  onPrimary?: () => void;
  previewEvents?: React.DOMAttributes<HTMLButtonElement>;
  /** 是否处于停止态（生成中时默认为 true，显示「停止」按钮） */
  stopping?: boolean;
  /** 停止按钮文案，默认「停止」 */
  stopLabel?: string;
  /** 停止回调 */
  onStop?: () => void;
  /** 不可生成原因：仅在禁用按钮上作为 title 悬浮说明。 */
  warningText?: string;
  /** 是否把不可生成原因同时展示在按钮上方（触屏与未悬停场景可见）。 */
  showWarningText?: boolean;
  className?: string;
}

/** 漫画检查器底部固定生成栏：空闲时显示生成选项，生成时原位切换为停止。 */
export const ComicGenerateBar: React.FC<ComicGenerateBarProps> = ({
  primaryLabel,
  generationOptions,
  requestCount = 1,
  primaryIcon,
  cost,
  costLabel,
  generating = false,
  progressText,
  disabled = false,
  onPrimary,
  previewEvents,
  stopping,
  stopLabel,
  onStop,
  warningText,
  showWarningText = false,
  className = '',
}) => {
  const countText = requestCount > 1 ? t('{0} 次', [requestCount]) : '';
  const showCost = !generating && cost !== undefined && cost > 0;
  const showStop = Boolean((stopping ?? generating) && onStop);
  const disabledReason = disabled ? (warningText || t('当前不可生成')) : undefined;
  const visibleWarning = !generating && showWarningText ? disabledReason : undefined;
  return (
    <div className={`flex-none border-t border-gray-200/70 bg-transparent px-3 py-2.5 dark:border-gray-800/70 ${className}`}>
      {visibleWarning && (
        <p className="mb-2 text-micro leading-snug text-amber-700 dark:text-amber-300">{visibleWarning}</p>
      )}
      <div className="flex items-stretch gap-2">
        {generating ? (
          <button
            type="button"
            disabled
            className="generation-action-button generation-action-button--workbench generation-action-button--loading flex h-11 min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold"
          >
            <InlineSpinner className="flex-none !text-current" />
            <span className="truncate">{progressText || t('生成中…')}</span>
          </button>
        ) : (
          <button
            type="button"
            {...previewEvents}
            disabled={disabled || !onPrimary}
            title={disabledReason}
            aria-label={countText ? [primaryLabel, countText].join(' · ') : primaryLabel}
            onClick={onPrimary}
            className="generation-action-button generation-action-button--workbench flex h-11 min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold"
          >
            {primaryIcon}
            <span className="truncate">{primaryLabel}</span>
            {countText && <span className="flex-none tabular-nums">· {countText}</span>}
            {showCost && (
              <span className="generation-action-button__cost flex-none">
                {costLabel || `${cost} Anlas`}
              </span>
            )}
          </button>
        )}
        {!generating && generationOptions && (
          <GenerationOptionsPopover above width={360} zIndex={2120}>{generationOptions}</GenerationOptionsPopover>
        )}
        {showStop && (
          <button
            type="button"
            data-appearance="control"
            data-tone="danger"
            onClick={onStop}
            className={`${TOOLBAR_CONTROL_CLASS} h-11! min-h-11! shrink-0 whitespace-nowrap border-red-200 bg-red-50/70 px-3 text-red-600 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/50`}
          >
            {stopLabel || t('停止')}
          </button>
        )}
      </div>
    </div>
  );
};

/** 复用 Atelier 实验室同款提示词框：自带提示词库取用/保存、整理校对、橡皮擦清空/撤销、复制与常驻 Tag 翻译权重栏。 */
export const ComicPromptField: React.FC<{
  label: string;
  ariaLabel?: string;
  value: string;
  placeholder: string;
  rows?: number;
  compact?: boolean;
  hideHeader?: boolean;
  hideToolbarActions?: boolean;
  collapsibleTranslations?: boolean;
  /** 漫画窄栏默认折叠翻译区为一行摘要；可显式传 false 恢复逐词展开。 */
  defaultTranslationsCollapsed?: boolean;
  /** 漫画窄栏展开后交由外层面板单层滚动，不套内部 maxHeight 与滚动。 */
  unboundedTranslationFlow?: boolean;
  weightControlsOnSelect?: boolean;
  libraryField?: React.ComponentProps<typeof TagAutocompleteTextarea>['libraryField'];
  promptLibraryActions?: boolean | 'save';
  promptTidy?: PromptTidyOptions;
  warningTags?: ReadonlyMap<string, string>;
  onChange: (next: string) => void;
  onCopy?: (value: string, label: string) => void;
}> = ({
  label,
  ariaLabel,
  value,
  placeholder,
  rows = 3,
  compact = false,
  hideHeader = false,
  hideToolbarActions = false,
  collapsibleTranslations = true,
  defaultTranslationsCollapsed = true,
  unboundedTranslationFlow = true,
  weightControlsOnSelect = true,
  libraryField,
  promptLibraryActions = true,
  promptTidy,
  warningTags,
  onChange,
  onCopy,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const clearSlot = useRef<HTMLSpanElement>(null);
  const expectedAriaLabel = ariaLabel || label;
  useEffect(() => {
    if (typeof document === 'undefined' || document.getElementById(COMIC_PROMPT_POPUP_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = COMIC_PROMPT_POPUP_STYLE_ID;
    style.textContent = COMIC_PROMPT_POPUP_STYLE;
    document.head.appendChild(style);
  }, []);
  // 点击空白处立即收起主提示词补全浮层（候选区与输入框内部点击保持不变）
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handlePointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      const target = event.target instanceof Element ? event.target : null;
      if (!root || !target || target.closest('[role="listbox"]')) return;
      const textarea = root.querySelector<HTMLTextAreaElement>('textarea[aria-expanded="true"]');
      if (!textarea || textarea.getAttribute('aria-label') !== expectedAriaLabel) return;
      if (target === textarea || textarea.contains(target)) return;
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [expectedAriaLabel]);
  return (
    <div ref={rootRef} className="space-y-1.5" data-comic-prompt-field="">
      {hideHeader ? (
        <span ref={clearSlot} className={hideToolbarActions ? 'hidden' : 'flex items-center justify-end gap-0.5'} aria-hidden={hideToolbarActions || undefined} />
      ) : (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className={`min-w-0 truncate ${COMIC_FIELD_LABEL_CLASS}`}>
            {label}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <span ref={clearSlot} className={hideToolbarActions ? 'hidden' : 'inline-flex items-center gap-0.5'} />
            {onCopy && !hideToolbarActions && (
              <PromptCopyButton
                onClick={() => onCopy(value, label)}
                title={t('复制{0}', [label])}
              />
            )}
          </div>
        </div>
      )}
      <TagAutocompleteTextarea
        resizable
        rows={rows}
        aria-label={ariaLabel || label}
        clearActionSlotRef={clearSlot}
        libraryField={libraryField}
        promptLibraryActions={hideToolbarActions ? false : promptLibraryActions}
        promptTidy={hideToolbarActions ? undefined : promptTidy}
        warningTags={warningTags}
        autoHeightMax={compact ? '96px' : '144px'}
        compactToolbar
        collapsibleTranslations={collapsibleTranslations}
        defaultTranslationsCollapsed={defaultTranslationsCollapsed}
        unboundedTranslationFlow={unboundedTranslationFlow}
        weightControlsOnSelect={weightControlsOnSelect}
        tagAssistEnabled
        value={value}
        onValueChange={onChange}
        placeholder={placeholder}
        data-appearance="control"
        className={`w-full rounded-[var(--workspace-control-radius,0.5rem)] border border-gray-200 bg-gray-50 font-mono font-normal leading-relaxed text-gray-900 outline-none focus:ring-1 focus:ring-[var(--nai-accent)] dark:border-gray-800 dark:bg-gray-800 dark:text-gray-200 ${compact ? 'min-h-14 p-2 text-xs' : 'min-h-20 p-3 text-sm'}`}
      />
    </div>
  );
};

export const ChainThumb: React.FC<{ image?: string; kind: 'style' | 'character'; sizeClass?: string }> = ({
  image,
  kind,
  sizeClass = 'h-8 w-8',
}) => {
  if (image) {
    return (
      <img
        src={image}
        alt=""
        loading="lazy"
        className={`${sizeClass} flex-none rounded-md border border-gray-200/80 object-cover dark:border-gray-700`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} flex flex-none items-center justify-center rounded-md border border-gray-200/80 bg-gray-100/90 text-gray-400 dark:border-gray-700 dark:bg-gray-800`}
    >
      {kind === 'style' ? <Palette className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
    </span>
  );
};


export const AnchorCharacterPicker: React.FC<{
  query: string;
  onChangeQuery: (q: string) => void;
  characterChains: PromptChain[];
  dictResults: CharacterDictionaryEntry[];
  dictLoading: boolean;
  onAddBlank: () => void;
  onAddFromChain: (char: PromptChain) => void;
  onAddFromDict: (entry: CharacterDictionaryEntry) => void;
}> = ({
  query,
  onChangeQuery,
  characterChains,
  dictResults,
  dictLoading,
  onAddBlank,
  onAddFromChain,
  onAddFromDict,
}) => (
  <div className="appearance-group space-y-1.5 rounded-xl border border-gray-200/80 bg-white p-1.5 dark:border-gray-700/80 dark:bg-gray-900/80">
    <button
      type="button"
      {...COMIC_CONTROL_PROPS}
      data-control-size="compact"
      aria-label={t('直接新建角色定位')}
      onClick={onAddBlank}
      className="flex w-full items-center justify-center gap-1 rounded-[var(--workspace-control-radius,0.5rem)] border border-dashed border-[color-mix(in_srgb,var(--nai-accent)_35%,transparent)] bg-[color-mix(in_srgb,var(--nai-accent)_8%,transparent)] px-2 py-1 text-meta font-semibold text-[var(--nai-accent)] transition hover:bg-[color-mix(in_srgb,var(--nai-accent)_14%,transparent)]"
    >
      <Plus className="h-3 w-3" />
      <span>{t('新建角色定位')}</span>
    </button>
    <div className="relative">
      <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
      <input
        type="text"
        data-appearance="control"
        data-tone="neutral"
        data-control-size="compact"
        aria-label={t('搜索角色库或 Danbooru 角色')}
        value={query}
        onChange={e => onChangeQuery(e.target.value)}
        placeholder={t('搜角色库或 Danbooru…')}
        className="mobile-touch w-full rounded-[var(--workspace-control-radius,0.5rem)] border border-gray-200 bg-gray-50 py-1 pl-6 pr-2 text-meta text-gray-900 outline-none transition focus:border-[var(--nai-accent)] focus:bg-white dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100"
      />
    </div>
    <div className="max-h-44 space-y-1 overflow-y-auto">
      {characterChains.length > 0 && (
        <div className="space-y-0.5">
          <div className="px-1.5 text-micro font-semibold text-gray-400">{t('我的角色库')}</div>
          {characterChains.map(char => {
            const subtitle = char.description?.trim()
              || char.tags?.slice(0, 3).join(' · ')
              || char.basePrompt?.trim()
              || '';
            return (
              <button
                key={char.id}
                type="button"
                data-control-size="compact"
                onClick={() => onAddFromChain(char)}
                className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-meta hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]"
              >
                <ChainThumb image={char.previewImage} kind="character" sizeClass="h-6 w-6" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium text-gray-800 dark:text-gray-100">{char.name}</span>
                  {subtitle && (
                    <span className="truncate text-micro text-gray-400 dark:text-gray-500" title={subtitle}>{subtitle}</span>
                  )}
                </span>
                <span className="flex-none text-[var(--nai-accent)]">+ {t('加入')}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="space-y-0.5">
        <div className="flex items-center justify-between px-1.5 text-micro font-semibold text-gray-400">
          <span>{t('Danbooru 词库角色')}</span>
          {dictLoading && <InlineSpinner className="text-gray-400" />}
        </div>
        {!query.trim() ? null : dictResults.length > 0 ? (
          dictResults.map(entry => (
            <button
              key={entry.name}
              type="button"
              data-control-size="compact"
              onClick={() => onAddFromDict(entry)}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-meta hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]"
            >
              <span className="min-w-0 flex-1 truncate font-medium text-gray-800 dark:text-gray-100">{entry.chinese || entry.name}</span>
              <span className="max-w-28 truncate font-mono text-micro text-gray-400">{entry.name}</span>
              <span className="flex-none text-[var(--nai-accent)]">+ {t('加入')}</span>
            </button>
          ))
        ) : !dictLoading ? (
          <p className="px-2 py-1 text-micro text-gray-400">{t('词库中未找到匹配角色')}</p>
        ) : null}
      </div>
    </div>
  </div>
);


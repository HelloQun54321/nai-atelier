import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { ChevronRight, Palette, Plus, Search, UserPlus } from 'lucide-react';
import { t } from '../../services/i18n';
import type { CharacterDictionaryEntry } from '../../services/tagDictionary';
import { COMIC_BUBBLE_SHAPES } from '../../services/comic/comicArtwork';
import { ComicBubbleShapeIcon } from './ComicBubbleShapeIcon';
import type {
  ComicAnchor,
  ComicAnchorKind,
  ComicBubbleShape,
  ComicDialogueMode,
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

export const ANCHOR_META: Record<ComicAnchorKind, { label: string; dotClass: string; badgeClass: string }> = {
  character: { label: '角色定位', dotClass: 'bg-blue-600', badgeClass: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' },
  scene: { label: '场景定位', dotClass: 'bg-emerald-600', badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  bubble: { label: '气泡定位', dotClass: 'bg-amber-600', badgeClass: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' },
  inset: { label: '叠框特写', dotClass: 'bg-purple-600', badgeClass: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300' },
};

export const ANCHOR_LEGEND: ReadonlyArray<{ kind: ComicAnchorKind; label: string }> = [
  { kind: 'character', label: '角色' },
  { kind: 'scene', label: '场景' },
  { kind: 'bubble', label: '气泡' },
  { kind: 'inset', label: '叠框' },
];

/** 角色 / 场景 / 气泡 / 叠框特写定位点的颜色图例。 */
export const AnchorLegend: React.FC = () => (
  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-micro text-gray-500 dark:text-gray-400">
    {ANCHOR_LEGEND.map(item => (
      <span key={item.kind} className="inline-flex items-center gap-1">
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${ANCHOR_META[item.kind].dotClass}`} />
        <span>{t(item.label)}</span>
      </span>
    ))}
  </div>
);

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

/** 统一轻激活态类名：主题变量柔透底 + 细描边 + 强调文字，替代手拼 indigo 与 ring 堆叠。 */
export const COMIC_ACTIVE_CONTROL_CLASS = 'border-[color-mix(in_srgb,var(--nai-accent)_36%,transparent)] bg-[color-mix(in_srgb,var(--nai-accent)_12%,transparent)] text-indigo-700 ring-1 ring-inset ring-[color-mix(in_srgb,var(--nai-accent)_36%,transparent)] dark:text-indigo-300';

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
  const toggle = () => {
    if (!collapsible) return;
    const next = !isOpen;
    if (!isControlled) setInnerOpen(next);
    onOpenChange?.(next);
  };

  return (
    <section className={`border-b border-gray-200/60 last:border-b-0 dark:border-gray-800/60 ${className}`}>
      <div
        className={`flex items-center gap-2 px-3.5 ${collapsible ? 'min-h-9 cursor-pointer select-none py-1.5 hover:bg-gray-50/70 dark:hover:bg-gray-800/30' : 'pt-3 pb-1.5'}`}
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
      {isOpen && children !== undefined && children !== null && children !== false && (
        <div className={`space-y-2.5 px-3.5 pb-3.5 ${bodyClassName}`}>
          {children}
        </div>
      )}
    </section>
  );
};

export interface ComicMiniIconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title'> {
  label: string;
  danger?: boolean;
  active?: boolean;
}

/** 漫画检查器 28px 迷你图标按钮（规格 §1.4）。 */
export const ComicMiniIconButton = forwardRef<HTMLButtonElement, ComicMiniIconButtonProps>(({
  label,
  danger = false,
  active = false,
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
    data-active={active || undefined}
    aria-label={label}
    title={label}
    className={`inline-flex h-7 w-7 flex-none items-center justify-center rounded-[var(--workspace-control-radius,0.5rem)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nai-accent)] disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0 ${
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
  /** 主按钮文案：「生成」或「重新生成」 */
  primaryLabel: string;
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
  onPrimary: () => void;
  /** 是否处于停止态（生成中时默认为 true，显示「停止」按钮） */
  stopping?: boolean;
  /** 停止按钮文案，默认「停止」 */
  stopLabel?: string;
  /** 停止回调 */
  onStop?: () => void;
  /** 不可生成/超出免费规格提示：按钮禁用时用于 title 与轻量文案 */
  warningText?: string;
  /** 页面中部已有同义提示（如“请先点选画格”）时隐藏底栏重复警告，按钮 title 仍保留原因。 */
  hideWarning?: boolean;
  className?: string;
}

/** 漫画检查器底部固定生成栏：对齐实验室单颗主生成按钮（内联费用徽标、阶段进度与停止交互）。 */
export const ComicGenerateBar: React.FC<ComicGenerateBarProps> = ({
  primaryLabel,
  primaryIcon,
  cost,
  costLabel,
  generating = false,
  progressText,
  disabled = false,
  onPrimary,
  stopping,
  stopLabel,
  onStop,
  warningText,
  hideWarning = false,
  className = '',
}) => {
  const showCost = !generating && cost !== undefined && cost > 0;
  const showStop = Boolean((stopping ?? generating) && onStop);
  const disabledReason = disabled ? (warningText || t('当前不可生成')) : undefined;
  return (
    <div className={`flex-none border-t border-gray-200/70 bg-transparent px-3 py-2.5 dark:border-gray-800/70 ${className}`}>
      {warningText && !hideWarning && !generating && (
        <p className="mb-1.5 truncate text-micro font-medium text-amber-600 dark:text-amber-400" title={warningText}>
          {warningText}
        </p>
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
            disabled={disabled}
            title={disabledReason}
            aria-label={primaryLabel}
            onClick={onPrimary}
            className="generation-action-button generation-action-button--workbench flex h-11 min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold"
          >
            {primaryIcon}
            <span className="truncate">{primaryLabel}</span>
            {showCost && (
              <span className="generation-action-button__cost flex-none">
                {costLabel || `${cost} Anlas`}
              </span>
            )}
          </button>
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
  const clearSlot = useRef<HTMLSpanElement>(null);
  return (
    <div className="space-y-1.5">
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
          {characterChains.map(char => (
            <button
              key={char.id}
              type="button"
              onClick={() => onAddFromChain(char)}
              className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-meta hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]"
            >
              <ChainThumb image={char.previewImage} kind="character" sizeClass="h-6 w-6" />
              <span className="min-w-0 flex-1 truncate font-medium text-gray-800 dark:text-gray-100">{char.name}</span>
              <span className="flex-none text-[var(--nai-accent)]">+ {t('加入')}</span>
            </button>
          ))}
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

export const BubbleAnchorEditor: React.FC<{
  anchor: ComicAnchor;
  dialogueMode?: ComicDialogueMode;
  onChangeText: (text: string) => void;
  onChangeShape: (shape: ComicBubbleShape) => void;
  onConvert: () => void;
}> = ({
  anchor,
  dialogueMode,
  onChangeText,
  onChangeShape,
  onConvert,
}) => {
  const [expanded, setExpanded] = useState(false);
  const currentShape: ComicBubbleShape = anchor.bubbleShape || 'soft';
  const visibleShapeIds = CORE_BUBBLE_SHAPE_IDS.includes(currentShape)
    ? CORE_BUBBLE_SHAPE_IDS
    : [...CORE_BUBBLE_SHAPE_IDS.slice(0, 3), currentShape];
  const displayedShapes = expanded
    ? COMIC_BUBBLE_SHAPES
    : COMIC_BUBBLE_SHAPES.filter(shape => visibleShapeIds.includes(shape.id));

  return (
    <div className="appearance-group space-y-2 rounded-lg p-2.5">
      <div className="flex items-center justify-between gap-1">
        <span className={COMIC_FIELD_LABEL_CLASS}>
          {t('气泡预览')}
        </span>
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            onConvert();
          }}
          className="flex-none rounded-md bg-amber-600 px-1.5 py-0.5 text-micro font-semibold text-white transition hover:bg-amber-500"
        >
          {dialogueMode === 'ai-bubble' ? t('转为后期文字') : t('转为可编辑气泡')}
        </button>
      </div>
      <input
        type="text"
        data-appearance="control"
        data-tone="neutral"
        value={anchor.bubbleText || ''}
        onClick={e => e.stopPropagation()}
        onChange={e => onChangeText(e.target.value)}
        placeholder={t('留空 = AI 画空泡；填词 = AI 直出文字')}
        className="w-full rounded-[var(--workspace-control-radius,0.5rem)] border border-gray-200 bg-white px-2.5 py-1 text-meta text-gray-900 outline-none focus:border-[var(--nai-accent)] dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100"
      />
      <div className="grid grid-cols-4 gap-1">
        {displayedShapes.map(shape => {
          const isActive = currentShape === shape.id && !anchor.customAssetId;
          return (
            <button
              key={shape.id}
              type="button"
              title={t(shape.label)}
              aria-pressed={isActive}
              {...COMIC_CONTROL_PROPS}
              data-active={isActive || undefined}
              onClick={e => {
                e.stopPropagation();
                onChangeShape(shape.id);
              }}
              className={`flex flex-col items-center justify-center rounded-[var(--workspace-control-radius,0.5rem)] border px-1 py-0.5 text-micro outline-none transition focus-visible:ring-2 focus-visible:ring-[var(--nai-accent)] ${isActive ? `${COMIC_ACTIVE_CONTROL_CLASS} font-semibold` : 'border-transparent text-gray-600 hover:border-gray-200 hover:bg-gray-50 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:bg-white/5'}`}
            >
              <ComicBubbleShapeIcon shape={shape.id} className="h-4 w-6" />
              <span className="w-full truncate text-center">{t(shape.label)}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={e => {
          e.stopPropagation();
          setExpanded(open => !open);
        }}
        className="w-full text-center text-micro font-semibold text-[var(--nai-accent)] transition-colors hover:underline"
      >
        {expanded ? t('收起样式') : `${t('更多样式')} (${COMIC_BUBBLE_SHAPES.length})`}
      </button>
      {anchor.y > 0.55 && (
        <p className="text-micro text-amber-600/90 dark:text-amber-400/80">{t('上半区定位更稳')}</p>
      )}
    </div>
  );
};

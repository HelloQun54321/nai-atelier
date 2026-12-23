import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Palette, Plus, Search, UserPlus } from 'lucide-react';
import { t } from '../../services/i18n';
import type { CharacterDictionaryEntry } from '../../services/tagDictionary';
import type { ComicCustomAsset } from '../../services/comic/comicAssets';
import { COMIC_BUBBLE_SHAPES } from '../../services/comic/comicArtwork';
import { ComicBubbleShapeIcon } from './ComicBubbleShapeIcon';
import type {
  ComicAnchor,
  ComicAnchorKind,
  ComicBubbleShape,
  ComicDialogueMode,
  ComicPageDraft,
  ComicStickerKind,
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
  inset: { label: '特写框', dotClass: 'bg-purple-600', badgeClass: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300' },
};

export const ANCHOR_LEGEND: ReadonlyArray<{ kind: ComicAnchorKind; label: string }> = [
  { kind: 'character', label: '角色' },
  { kind: 'scene', label: '场景' },
  { kind: 'bubble', label: '气泡' },
  { kind: 'inset', label: '特写框' },
];

/** 角色 / 场景 / 气泡 / 特写框定位点的颜色图例。 */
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

export const STICKER_KINDS: Array<{ id: ComicStickerKind; label: string }> = [
  { id: 'speedlines', label: '速度线' },
  { id: 'sweat', label: '汗滴' },
  { id: 'anger', label: '青筋' },
  { id: 'sparkle', label: '星芒' },
  { id: 'exclamation', label: '惊叹 !' },
  { id: 'question', label: '问号 ?' },
  { id: 'shock', label: '震惊线' },
  { id: 'heart', label: '爱心' },
];

export const CORE_BUBBLE_SHAPE_IDS: ReadonlyArray<ComicBubbleShape> = ['soft', 'oval', 'shout', 'thought'];

export const shortModelLabel = (id: ComicV5ModelId): string => {
  if (id === 'nai-diffusion-5-full-medium') return 'Medium (14步)';
  if (id === 'nai-diffusion-5-curated') return 'Curated';
  return 'High';
};

/** 页面底色主题：与作品规格（ComicBookSpecModal）的白底/黑底取值保持一致，并与 AI 整页格缝风格双向同步。 */
export type ComicPageGutterTheme = 'white' | 'black-flashback';

export const isComicFlashbackPage = (draft: ComicPageDraft): boolean =>
  draft.creationMode === 'ai-page'
    ? draft.aiPage.gutterStyle === 'black-flashback'
    : draft.backgroundColor?.toLowerCase() === '#0f172a';

export const applyComicPageGutterTheme = (
  draft: ComicPageDraft,
  style: ComicPageGutterTheme,
): ComicPageDraft => ({
  ...draft,
  backgroundColor: style === 'black-flashback' ? '#0f172a' : '#ffffff',
  aiPage: { ...draft.aiPage, gutterStyle: style },
});

/** 底部生成栏只读状态回显：`逐格 · V5 High · 全彩` / `AI 整页 · V5 High · 全彩`。 */
export const comicStatusSummaryLabel = (draft: ComicPageDraft): string => {
  const mode = draft.creationMode === 'ai-page' ? t('AI 整页') : t('逐格');
  const model = draft.v5Model === 'nai-diffusion-5-full-medium'
    ? 'V5 Medium'
    : draft.v5Model === 'nai-diffusion-5-curated'
      ? 'V5 Curated'
      : 'V5 High';
  return `${mode} · ${model} · ${draft.colorMode === 'monochrome' ? t('黑白') : t('全彩')}`;
};

export const COMIC_FIELD_LABEL_CLASS = 'text-meta font-semibold text-gray-500 dark:text-gray-400';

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
    <section className={`border-b border-gray-200/70 last:border-b-0 dark:border-gray-800/70 ${className}`}>
      <div
        className={`flex h-10 items-center gap-2 px-4 ${collapsible ? 'cursor-pointer select-none hover:bg-gray-50/70 dark:hover:bg-gray-800/30' : ''}`}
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
            className="flex h-full min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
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
          <ChevronDown
            aria-hidden="true"
            className={`h-3.5 w-3.5 flex-none text-gray-400 transition-transform ${actions ? '' : 'ml-auto'} ${isOpen ? 'rotate-180' : ''}`}
          />
        )}
      </div>
      {isOpen && children !== undefined && children !== null && children !== false && (
        <div className={`space-y-3 px-4 pb-4 ${bodyClassName}`}>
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
    data-tone="ghost"
    data-active={active || undefined}
    aria-label={label}
    title={label}
    className={`inline-flex h-7! min-h-7! w-7! flex-none items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0 ${
      active
        ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60'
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

export interface ComicGenerateBarSecondaryAction {
  label: string;
  title?: string;
  disabled?: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
}

export interface ComicGenerateBarProps {
  /** 主按钮文案，例如「生成第 1 格」「生成整页」 */
  primaryLabel: string;
  /** 主按钮图标（可选） */
  primaryIcon?: React.ReactNode;
  /** 预估费用；为 0 或未传时不显示 __cost 标签 */
  cost?: number;
  /** 自定义费用文案（仅在 cost > 0 时显示） */
  costLabel?: string;
  /** 是否正在生成中 */
  generating?: boolean;
  /** 生成中时主按钮内显示的进度文字 */
  progressText?: string;
  /** 主按钮禁用态（非生成中时生效） */
  disabled?: boolean;
  /** 主按钮点击回调 */
  onPrimary: () => void;
  /** 次按钮（例如「整页」） */
  secondary?: ComicGenerateBarSecondaryAction;
  /** 是否处于停止态（生成中时默认为 true，显示 danger 描边「停止」按钮） */
  stopping?: boolean;
  /** 停止按钮文案，默认「停止」 */
  stopLabel?: string;
  /** 停止回调 */
  onStop?: () => void;
  /** 扣费/不可生成/超出免费规格提示；显示在信息行左侧，替代状态摘要且不另起一行 */
  warningText?: string;
  /** 极轻的只读状态回显（如 `逐格 · V5 High · 全彩`），点击跳回设定设置 */
  statusSummary?: string;
  onClickStatusSummary?: () => void;
  /** 当前页的轻量引导（下一步 / 回到分镜），只是小字入口，不占主按钮位 */
  guideAction?: { label: string; onClick: () => void };
  className?: string;
}

/** 漫画检查器底部固定生成栏：固定两行（状态/引导 + 生成操作），三页共用不跳动。 */
export const ComicGenerateBar: React.FC<ComicGenerateBarProps> = ({
  primaryLabel,
  primaryIcon,
  cost,
  costLabel,
  generating = false,
  progressText,
  disabled = false,
  onPrimary,
  secondary,
  stopping,
  stopLabel,
  onStop,
  warningText,
  statusSummary,
  onClickStatusSummary,
  guideAction,
  className = '',
}) => {
  const showCost = !generating && cost !== undefined && cost > 0;
  const showStop = Boolean((stopping ?? generating) && onStop);
  return (
    <div className={`flex-none border-t border-gray-200/70 bg-white px-3 py-2.5 dark:border-gray-800/70 dark:bg-gray-900 ${className}`}>
      <div className="mb-2 flex min-h-5 items-center justify-between gap-2">
        {warningText ? (
          <p className="min-w-0 flex-1 truncate text-micro font-medium text-amber-600 dark:text-amber-400" title={warningText}>{warningText}</p>
        ) : statusSummary ? (
          onClickStatusSummary ? (
            <button
              type="button"
              onClick={onClickStatusSummary}
              className="-ml-1 inline-flex min-w-0 flex-1 items-center gap-0.5 rounded px-1 py-0.5 text-micro tabular-nums text-gray-400 underline decoration-dotted underline-offset-2 transition-colors hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:text-gray-500 dark:hover:text-indigo-400"
            >
              <span className="truncate">{statusSummary}</span>
              <ChevronRight className="h-3 w-3 flex-none" aria-hidden="true" />
            </button>
          ) : (
            <p className="min-w-0 flex-1 truncate text-micro tabular-nums text-gray-400 dark:text-gray-500">{statusSummary}</p>
          )
        ) : (
          <span className="min-w-0 flex-1" />
        )}
        {guideAction && (
          <button
            type="button"
            onClick={guideAction.onClick}
            className="inline-flex flex-none items-center gap-0.5 whitespace-nowrap rounded px-1 py-0.5 text-micro font-medium text-indigo-600 transition-colors hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:text-indigo-300 dark:hover:text-indigo-200"
          >
            <span>{guideAction.label}</span>
            <ChevronRight className="h-3 w-3 flex-none" aria-hidden="true" />
          </button>
        )}
      </div>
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
        {showStop ? (
          <button
            type="button"
            data-appearance="control"
            data-tone="danger"
            onClick={onStop}
            className={`${TOOLBAR_CONTROL_CLASS} h-11! min-h-11! shrink-0 whitespace-nowrap border-red-200 bg-red-50/70 px-3 text-red-600 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/50`}
          >
            {stopLabel || t('停止')}
          </button>
        ) : secondary ? (
          <button
            type="button"
            data-appearance="control"
            data-tone="neutral"
            disabled={secondary.disabled}
            title={secondary.title}
            onClick={secondary.onClick}
            className={`${TOOLBAR_CONTROL_CLASS} h-11! min-h-11! shrink-0 whitespace-nowrap border-gray-200 bg-white px-3 text-gray-700 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-700`}
          >
            {secondary.icon}
            <span>{secondary.label}</span>
          </button>
        ) : null}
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
        collapsibleTranslations={collapsibleTranslations && !value.trim()}
        weightControlsOnSelect={weightControlsOnSelect}
        tagAssistEnabled
        value={value}
        onValueChange={onChange}
        placeholder={placeholder}
        className={`w-full rounded-lg border border-gray-200 bg-gray-50 font-mono font-normal leading-relaxed text-gray-900 outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-200 ${compact ? 'min-h-14 p-2 text-xs' : 'min-h-20 p-3 text-sm'}`}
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

export const GutterStylePreviewIcon: React.FC<{ flashback?: boolean }> = ({ flashback = false }) => (
  <svg viewBox="0 0 28 20" aria-hidden="true" className="h-5 w-7 flex-none rounded border border-gray-300/80 dark:border-gray-600">
    <rect width="28" height="20" fill={flashback ? '#111827' : '#ffffff'} />
    <rect x="2.5" y="2.5" width="23" height="6.5" rx="0.8" fill={flashback ? '#4b5563' : '#e5e7eb'} stroke={flashback ? '#ffffff' : '#111827'} strokeWidth="1.2" />
    <rect x="2.5" y="11" width="10.5" height="6.5" rx="0.8" fill={flashback ? '#4b5563' : '#e5e7eb'} stroke={flashback ? '#ffffff' : '#111827'} strokeWidth="1.2" />
    <rect x="15" y="11" width="10.5" height="6.5" rx="0.8" fill={flashback ? '#4b5563' : '#e5e7eb'} stroke={flashback ? '#ffffff' : '#111827'} strokeWidth="1.2" />
  </svg>
);

export const ComicStickerIcon: React.FC<{ kind: ComicStickerKind; className?: string }> = ({ kind, className = 'h-5 w-5' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    {kind === 'speedlines' && (
      <g stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map(deg => {
          const rad = (deg * Math.PI) / 180;
          return (
            <line
              key={deg}
              x1={12 + Math.cos(rad) * 5.2}
              y1={12 + Math.sin(rad) * 5.2}
              x2={12 + Math.cos(rad) * 10.5}
              y2={12 + Math.sin(rad) * 10.5}
            />
          );
        })}
      </g>
    )}
    {kind === 'sweat' && (
      <g>
        <path d="M12 3C16.5 9.2 17.5 19 12 19C6.5 19 7.5 9.2 12 3Z" fill="#dbeafe" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M10.2 11.2C9.4 13 9.8 15.2 11.3 15.7" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
      </g>
    )}
    {kind === 'anger' && (
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M9.5 4.5Q9.5 9.5 4.5 9.5" />
        <path d="M14.5 4.5Q14.5 9.5 19.5 9.5" />
        <path d="M9.5 19.5Q9.5 14.5 4.5 14.5" />
        <path d="M14.5 19.5Q14.5 14.5 19.5 14.5" />
      </g>
    )}
    {kind === 'sparkle' && (
      <g fill="currentColor">
        <path d="M12 2Q13.2 10.8 22 12Q13.2 13.2 12 22Q10.8 13.2 2 12Q10.8 10.8 12 2Z" />
        <circle cx="18.2" cy="5.8" r="1.4" />
      </g>
    )}
    {kind === 'exclamation' && (
      <text x="12" y="13.5" textAnchor="middle" dominantBaseline="central" fontSize="18" fontWeight="900" fill="currentColor">!</text>
    )}
    {kind === 'question' && (
      <text x="12" y="13.5" textAnchor="middle" dominantBaseline="central" fontSize="18" fontWeight="900" fill="currentColor">?</text>
    )}
    {kind === 'shock' && (
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        {[5, 8.5, 12, 15.5, 19].map((x, idx) => (
          <line key={x} x1={x} y1={idx % 2 === 0 ? 4.5 : 3} x2={x + (idx % 2 === 0 ? 0.5 : -0.5)} y2={idx % 2 === 0 ? 19.5 : 21} />
        ))}
      </g>
    )}
    {kind === 'heart' && (
      <path d="M12 20C5.5 15.2 4 8.2 8.2 6C10.4 4.8 12 6.8 12 8.2C12 6.8 13.6 4.8 15.8 6C20 8.2 18.5 15.2 12 20Z" fill="currentColor" />
    )}
  </svg>
);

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
  <div className="appearance-group space-y-1.5 rounded-xl border border-indigo-200 bg-white p-1.5 dark:border-indigo-800 dark:bg-gray-900">
    <button
      type="button"
      data-appearance="control"
      data-tone="neutral"
      aria-label={t('直接新建角色定位')}
      onClick={onAddBlank}
      className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-indigo-300 bg-indigo-50 px-2 py-1 text-meta font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
    >
      <Plus className="h-3 w-3" />
      <span>{t('新建角色定位')}</span>
    </button>
    <div className="relative">
      <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
      <input
        type="text"
        aria-label={t('搜索角色库或 Danbooru 角色')}
        value={query}
        onChange={e => onChangeQuery(e.target.value)}
        placeholder={t('搜角色库或 Danbooru…')}
        className="mobile-touch h-8 w-full rounded-xl border border-gray-200 bg-gray-50 py-1 pl-6 pr-2 text-meta text-gray-900 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100"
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
              className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-meta hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
            >
              <ChainThumb image={char.previewImage} kind="character" sizeClass="h-6 w-6" />
              <span className="min-w-0 flex-1 truncate font-medium text-gray-800 dark:text-gray-100">{char.name}</span>
              <span className="flex-none text-indigo-600 dark:text-indigo-300">+ {t('加入')}</span>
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
              className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-meta hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
            >
              <span className="min-w-0 flex-1 truncate font-medium text-gray-800 dark:text-gray-100">{entry.chinese || entry.name}</span>
              <span className="max-w-28 truncate font-mono text-micro text-gray-400">{entry.name}</span>
              <span className="flex-none text-indigo-600 dark:text-indigo-300">+ {t('加入')}</span>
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
  dialogueMode: ComicDialogueMode;
  customBubbleAssets?: ComicCustomAsset[];
  onChangeText: (text: string) => void;
  onChangeShape: (shape: ComicBubbleShape) => void;
  onChangeCustomAssetId?: (customAssetId: string | undefined) => void;
  onChangeAiPromptTags?: (aiPromptTags: string) => void;
  onConvert: () => void;
}> = ({
  anchor,
  dialogueMode,
  customBubbleAssets = [],
  onChangeText,
  onChangeShape,
  onChangeCustomAssetId,
  onChangeAiPromptTags,
  onConvert,
}) => {
  const [expanded, setExpanded] = useState(false);
  const currentShape: ComicBubbleShape = anchor.bubbleShape || 'soft';
  const hasCustomSelected = Boolean(anchor.customAssetId);
  const visibleShapeIds = CORE_BUBBLE_SHAPE_IDS.includes(currentShape)
    ? CORE_BUBBLE_SHAPE_IDS
    : [...CORE_BUBBLE_SHAPE_IDS.slice(0, 3), currentShape];
  const displayedShapes = expanded
    ? COMIC_BUBBLE_SHAPES
    : COMIC_BUBBLE_SHAPES.filter(shape => visibleShapeIds.includes(shape.id));

  return (
    <div className="space-y-1.5 rounded-lg border border-amber-200/80 bg-amber-50/40 p-2 dark:border-amber-900/50 dark:bg-amber-950/20">
      <div className="flex items-center justify-between gap-1">
        <span className="text-micro font-medium text-amber-800 dark:text-amber-200">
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
          {t('转为可编辑气泡')}
        </button>
      </div>
      <input
        type="text"
        value={anchor.bubbleText || ''}
        onClick={e => e.stopPropagation()}
        onChange={e => onChangeText(e.target.value)}
        placeholder={dialogueMode === 'ai-text' ? t('短台词（直出）') : t('输入台词…')}
        className="w-full rounded-xl border border-gray-200 bg-white px-2.5 py-1 text-meta text-gray-900 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100"
      />
      <div className={`grid gap-1 ${expanded ? 'grid-cols-3' : 'grid-cols-4'}`}>
        {displayedShapes.map(shape => (
          <button
            key={shape.id}
            type="button"
            title={t(shape.label)}
            aria-pressed={!hasCustomSelected && currentShape === shape.id}
            onClick={e => {
              e.stopPropagation();
              onChangeShape(shape.id);
              onChangeCustomAssetId?.(undefined);
            }}
            className={`flex flex-col items-center rounded-lg border px-1 py-0.5 text-micro outline-none transition focus-visible:ring-2 focus-visible:ring-indigo-500 ${!hasCustomSelected && currentShape === shape.id ? 'border-amber-400 bg-white font-semibold text-amber-700 shadow-xs dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-200' : 'border-transparent bg-white/80 text-gray-700 hover:border-amber-300 dark:bg-gray-800/80 dark:text-gray-100 dark:hover:border-amber-500/60'}`}
          >
            <ComicBubbleShapeIcon shape={shape.id} className="h-4 w-6" />
            <span className="w-full truncate text-center">{t(shape.label)}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={e => {
          e.stopPropagation();
          setExpanded(open => !open);
        }}
        className="w-full text-center text-micro font-semibold text-amber-700 hover:underline dark:text-amber-300"
      >
        {expanded ? t('收起样式') : `${t('更多样式')} (${COMIC_BUBBLE_SHAPES.length})`}
      </button>

      {customBubbleAssets.length > 0 && onChangeCustomAssetId && (
        <div className="space-y-1 border-t border-amber-200/70 pt-1.5 dark:border-amber-900/50">
          <div className="flex items-center justify-between text-micro font-medium text-amber-800/90 dark:text-amber-200/90">
            <span>{t('自定义气泡')}</span>
            {hasCustomSelected && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onChangeCustomAssetId(undefined);
                }}
                className="text-micro font-semibold text-amber-700 hover:underline dark:text-amber-300"
              >
                {t('改回内置')}
              </button>
            )}
          </div>
          <div className="grid max-h-24 grid-cols-4 gap-1 overflow-y-auto">
            {customBubbleAssets.map(asset => {
              const active = anchor.customAssetId === asset.id;
              return (
                <button
                  key={asset.id}
                  type="button"
                  title={asset.aiDescription || asset.name}
                  aria-label={t('选择自定义气泡 {0}', [asset.name])}
                  aria-pressed={active}
                  onClick={e => {
                    e.stopPropagation();
                    onChangeCustomAssetId(active ? undefined : asset.id);
                  }}
                  className={`flex flex-col items-center gap-0.5 rounded-lg border p-0.5 transition ${active ? 'border-amber-400 bg-white shadow-xs dark:border-amber-500 dark:bg-amber-950/60' : 'border-transparent bg-white/80 hover:border-amber-300 dark:bg-gray-800/80 dark:hover:border-amber-500/60'}`}
                >
                  <img src={asset.url} alt={asset.name} className="h-5 w-full object-contain" />
                  <span className="w-full truncate text-center text-micro text-gray-700 dark:text-gray-200">{asset.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {onChangeAiPromptTags && (
        <input
          type="text"
          aria-label={t('气泡英文生图特征词')}
          value={anchor.aiPromptTags || ''}
          onClick={e => e.stopPropagation()}
          onChange={e => onChangeAiPromptTags(e.target.value)}
          placeholder={t('AI 识别词（如 spiked speech bubble, thick border）')}
          className="w-full rounded-xl border border-amber-200/80 bg-white/90 px-2.5 py-1 font-mono text-micro text-gray-700 outline-none focus:border-amber-400 dark:border-amber-900/60 dark:bg-gray-900/80 dark:text-gray-200"
        />
      )}
    </div>
  );
};

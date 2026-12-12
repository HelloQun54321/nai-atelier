import React, { useMemo, useRef } from 'react';
import {
  Archive, Check, FolderKanban, FolderOpen, Layers, Palette, Shirt,
  SlidersHorizontal, Sparkles, User, type LucideIcon,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { referenceFolderTree, type ReferenceModeKey } from '../../services/referenceFolders';
import type { useReferenceFolders } from '../../services/useReferenceFolders';
import {
  mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences,
} from '../../services/imageDisplayPreferences';
import { ShortestColumnMasonry, useMasonryColumnCount } from '../ShortestColumnMasonry';
import { useImageRatios } from '../useImageRatios';
import { SmartImage } from '../SmartImage';
import { ViewableImage } from '../ImageLightbox';
import { ImageCardActions } from '../ImageCardActions';
import { IMAGE_CARD_ACTION_CLASS } from '../ImageShareActions';
import { BackButton } from '../DesignSystem';
import { REFERENCE_FOLDER_ALL, REFERENCE_FOLDER_NONE } from '../ReferenceFolderControls';
import './referenceStudio.css';

export interface ReferenceModeMeta {
  value: ReferenceModeKey;
  label: string;
  shortLabel: string;
  Icon: LucideIcon;
}

export const REFERENCE_MODE_META: ReferenceModeMeta[] = [
  { value: 'character', label: '角色', shortLabel: '角色', Icon: User },
  { value: 'style', label: '画风', shortLabel: '画风', Icon: Palette },
  { value: 'costume', label: '服装', shortLabel: '服装', Icon: Shirt },
  { value: 'character_style', label: '角色与画风', shortLabel: '角色+画风', Icon: Sparkles },
];

export const getReferenceModeMeta = (mode: string) =>
  REFERENCE_MODE_META.find(item => item.value === mode) || REFERENCE_MODE_META[3];

interface StudioSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  /** 可选：归一化后的实际有效值，会在轨道内以双层色带直观展示占比。 */
  effectiveValue?: number;
  ariaLabel?: string;
  onChange: (value: number) => void;
  /** 允许数字框输入超出滑轨范围的值（如 Vibe 强度的超范围负值或 >1）。 */
  allowUnboundedInput?: boolean;
  parseInput?: (raw: string) => number;
}

export const StudioSlider: React.FC<StudioSliderProps> = ({
  label, value, min, max, step = 0.05, defaultValue, effectiveValue,
  ariaLabel, onChange, allowUnboundedInput = false, parseInput,
}) => {
  const safeMin = Number.isFinite(min) ? min : -1;
  const safeMax = Number.isFinite(max) && max > safeMin ? max : safeMin + 1;
  const range = safeMax - safeMin;
  const clamp = (v: number) => Math.max(safeMin, Math.min(safeMax, v));
  const pct = (v: number) => ((clamp(v) - safeMin) / range) * 100;
  const hasZero = safeMin < 0 && safeMax > 0;
  const anchorPct = hasZero ? pct(0) : 0;
  const valuePct = pct(value);
  const fillLeft = Math.min(anchorPct, valuePct);
  const fillWidth = Math.abs(valuePct - anchorPct);

  const hasEffective = effectiveValue !== undefined && Math.abs(effectiveValue - value) > 0.004;
  const effPct = hasEffective ? pct(effectiveValue!) : valuePct;
  const effLeft = Math.min(anchorPct, effPct);
  const effWidth = Math.abs(effPct - anchorPct);

  const commitText = (raw: string) => {
    const parsed = parseInput ? parseInput(raw) : Number(raw);
    if (!Number.isFinite(parsed)) return;
    onChange(allowUnboundedInput ? parsed : clamp(parsed));
  };

  return (
    <div className="grid grid-cols-[44px_minmax(0,1fr)_52px] items-center gap-2">
      <span className="truncate text-meta font-medium text-gray-500 dark:text-gray-400">{label}</span>
      <div
        className="ref-slider-track"
        onDoubleClick={() => { if (defaultValue !== undefined) onChange(defaultValue); }}
      >
        <div className="ref-slider-rail">
          {hasEffective ? (
            <>
              <div className="ref-slider-fill ref-slider-fill--ghost" style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }} />
              <div className="ref-slider-fill" style={{ left: `${effLeft}%`, width: `${effWidth}%` }} />
            </>
          ) : (
            <div className="ref-slider-fill" style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }} />
          )}
        </div>
        {hasZero && <span className="ref-slider-zero" style={{ left: `${anchorPct}%` }} aria-hidden="true" />}
        <span className="ref-slider-thumb" style={{ left: `${valuePct}%` }} aria-hidden="true" />
        <input
          type="range"
          aria-label={ariaLabel || label}
          min={safeMin}
          max={safeMax}
          step={step}
          value={clamp(value)}
          onChange={event => onChange(Number(event.target.value))}
          className="ref-slider-input"
        />
      </div>
      <input
        type="number"
        aria-label={`${ariaLabel || label}`}
        min={allowUnboundedInput ? undefined : safeMin}
        max={allowUnboundedInput ? undefined : safeMax}
        step={step}
        value={value}
        onChange={event => commitText(event.target.value)}
        className="h-6.5 w-full rounded-md border border-gray-200 bg-transparent px-1.5 text-right font-mono text-xs text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-700/80 dark:text-gray-100"
      />
    </div>
  );
};

export type ReferenceLibraryView = 'active' | 'archived' | 'groups';

interface ReferenceDirectoryBarProps {
  store: ReturnType<typeof useReferenceFolders>;
  view: ReferenceLibraryView;
  onViewChange: (view: ReferenceLibraryView) => void;
  folderFilter: string;
  onFolderChange: (folderId: string) => void;
  onOpenFolderDialog: () => void;
  showGroups?: boolean;
  groupsCount?: number;
  archivedCount?: number;
}

/** 横向目录胶囊条：替代原生下拉框，点击直切目录 / 组合 / 归档，右侧一键整理目录。 */
export const ReferenceDirectoryBar: React.FC<ReferenceDirectoryBarProps> = ({
  store, view, onViewChange, folderFilter, onFolderChange, onOpenFolderDialog,
  showGroups = false, groupsCount = 0, archivedCount = 0,
}) => {
  useLanguage();
  const tree = useMemo(() => referenceFolderTree(store.state.folders), [store.state.folders]);
  const pillClass = (active: boolean) =>
    `inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors ${
      active
        ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
        : 'appearance-group border border-gray-200/90 bg-white/80 text-gray-600 hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700/80 dark:bg-gray-900/70 dark:text-gray-300 dark:hover:border-indigo-500/50'
    }`;

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <div className="ref-pill-strip min-w-0 flex-1" role="tablist" aria-label={t('资料库范围')}>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'active' && folderFilter === REFERENCE_FOLDER_ALL}
          onClick={() => { onViewChange('active'); onFolderChange(REFERENCE_FOLDER_ALL); }}
          className={pillClass(view === 'active' && folderFilter === REFERENCE_FOLDER_ALL)}
        >
          {t('全部')}
        </button>
        {store.ready && tree.length > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={view === 'active' && folderFilter === REFERENCE_FOLDER_NONE}
            onClick={() => { onViewChange('active'); onFolderChange(REFERENCE_FOLDER_NONE); }}
            className={pillClass(view === 'active' && folderFilter === REFERENCE_FOLDER_NONE)}
          >
            {t('未归类')}
          </button>
        )}
        {store.ready && tree.map(node => (
          <button
            key={node.id}
            type="button"
            role="tab"
            aria-selected={view === 'active' && folderFilter === node.id}
            onClick={() => { onViewChange('active'); onFolderChange(node.id); }}
            className={pillClass(view === 'active' && folderFilter === node.id)}
            title={node.name}
          >
            <FolderOpen className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
            <span className="max-w-28 truncate">{node.name}</span>
          </button>
        ))}
        {showGroups && (
          <button
            type="button"
            role="tab"
            aria-selected={view === 'groups'}
            onClick={() => onViewChange('groups')}
            className={pillClass(view === 'groups')}
          >
            <Layers className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
            <span>{t('组合')}</span>
            {groupsCount > 0 && <span className="opacity-75 font-mono text-[11px]">{groupsCount}</span>}
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={view === 'archived'}
          onClick={() => onViewChange('archived')}
          className={pillClass(view === 'archived')}
        >
          <Archive className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
          <span>{t('已归档')}</span>
          {archivedCount > 0 && <span className="opacity-75 font-mono text-[11px]">{archivedCount}</span>}
        </button>
      </div>
      <button
        type="button"
        disabled={!store.ready}
        onClick={onOpenFolderDialog}
        aria-label={t('整理目录')}
        title={t('整理目录')}
        className="appearance-group flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-gray-200/90 bg-white/80 text-gray-500 transition-colors hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700/80 dark:bg-gray-900/70 dark:text-gray-400"
      >
        <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};

interface ReferenceGalleryCardProps {
  id: string;
  name: string;
  imageUrl?: string;
  ratio: number;
  onImageRatio: (id: string, width: number, height: number) => void;
  slotNumbers: number[];
  selected: boolean;
  dimmed?: boolean;
  /** 左上角轻量微标（例如精准参考跨模式来源图标、氛围参考编码状态）。 */
  topLeftBadge?: React.ReactNode;
  /** 悬停右侧附加动作（放于详情按钮旁）。 */
  extraHoverActions?: React.ReactNode;
  /** 无原图时的极简占位（例如纯编码 Vibe）。 */
  placeholder?: React.ReactNode;
  onSelect: () => void;
  onOpenDetail: () => void;
}

/** 全站同构参考画廊卡片：复用 .gallery-image-card / .mobile-gallery-frame / .gallery-card-caption。 */
export const ReferenceGalleryCard: React.FC<ReferenceGalleryCardProps> = ({
  id, name, imageUrl, ratio, onImageRatio, slotNumbers, selected, dimmed = false,
  topLeftBadge, extraHoverActions, placeholder, onSelect, onOpenDetail,
}) => {
  useLanguage();
  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={name}
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={event => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onSelect();
        }
      }}
      className={`appearance-group mobile-gallery-item gallery-image-card press-reveal-surface group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-white transition-[border-color,box-shadow,transform] duration-200 hover:border-indigo-500 hover:shadow-lg hover:shadow-indigo-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-gray-850 dark:hover:border-indigo-500/60 ${
        selected
          ? '!border-indigo-500 ring-2 ring-indigo-500/25'
          : 'border-gray-200 dark:border-gray-800/80'
      } ${dimmed ? 'opacity-75' : ''}`}
    >
      <div className="gallery-card-visual relative flex min-w-0 flex-1 flex-col">
        <div
          className="appearance-media mobile-gallery-frame relative flex items-center justify-center overflow-hidden border-b border-gray-200/80 bg-gray-100 dark:border-gray-800 dark:bg-gray-900"
          style={{ '--mobile-image-ratio': String(ratio) } as React.CSSProperties}
        >
          {selected ? (
            <span data-image-action-left className="ref-slot-badge absolute left-2 top-2 z-20">
              {slotNumbers.length === 1 ? slotNumbers[0] : slotNumbers.slice(0, 2).join('·')}
            </span>
          ) : topLeftBadge ? (
            <div data-image-action-left className="absolute left-2 top-2 z-20 flex items-center gap-1">
              {topLeftBadge}
            </div>
          ) : null}

          <ImageCardActions singleColumn>
            {extraHoverActions}
            <button
              type="button"
              onClick={event => { event.stopPropagation(); onOpenDetail(); }}
              aria-label={t('详情：{0}', [name])}
              title={t('详情')}
              className={`hover-reveal-md ${IMAGE_CARD_ACTION_CLASS} inline-flex shrink-0 items-center justify-center transition`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </ImageCardActions>

          {imageUrl ? (
            <SmartImage
              src={imageUrl}
              alt={name}
              className="h-full w-full object-cover"
              onLoad={event => {
                const img = event.currentTarget;
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  onImageRatio(id, img.naturalWidth, img.naturalHeight);
                }
              }}
            />
          ) : (
            placeholder || (
              <div className="flex aspect-[3/4] w-full items-center justify-center bg-gradient-to-br from-indigo-500/10 to-violet-500/15 p-3 text-center text-xs font-medium text-gray-500 dark:text-gray-400">
                {t('仅编码')}
              </div>
            )
          )}
        </div>

        <div className="gallery-card-caption flex h-9 items-center justify-between gap-1.5 px-2.5">
          <span
            data-safe-mode-title="true"
            className="min-w-0 flex-1 truncate text-xs font-semibold text-gray-800 dark:text-gray-100"
            title={name}
          >
            {name}
          </span>
          {selected && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />}
        </div>
      </div>
    </article>
  );
};

interface ReferenceGalleryGridProps<T extends { id: string }> {
  items: T[];
  resetKey: string;
  ratioNamespace: 'character-ref' | 'vibe-ref';
  renderCard: (item: T, ratio: number, onRatio: (id: string, w: number, h: number) => void) => React.ReactNode;
}

/** 与全站风格串/收藏库同构的自适应画廊容器，自动贴合左半屏宽度排 3-4 列。 */
export function ReferenceGalleryGrid<T extends { id: string }>({
  items, resetKey, ratioNamespace, renderCard,
}: ReferenceGalleryGridProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageDisplay = useMobileImageDisplayPreferences();
  const [ratios, updateRatio] = useImageRatios(ratioNamespace);
  // 左半屏工作区卡宽下限 168px，且默认收敛上限防止首帧 ResizeObserver 尚未回调时闪出 5 列窄条
  const rawColumns = useMasonryColumnCount(imageDisplay, undefined, containerRef, 168, true);
  const columns = Math.min(rawColumns, 4);

  const estimateHeight = (item: T, columnWidth: number) => {
    const ratio = ratios[item.id] || 0.78;
    return Math.round(columnWidth / ratio) + 38;
  };

  return (
    <div ref={containerRef} className="min-w-0">
      {imageDisplay.layout === 'masonry' ? (
        <ShortestColumnMasonry
          resetKey={resetKey}
          items={items}
          columns={columns}
          getItemKey={item => item.id}
          estimateItemHeight={estimateHeight}
          renderItem={item => renderCard(item, ratios[item.id] || 0.78, updateRatio)}
        />
      ) : (
        <div
          className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid`}
          style={mobileGalleryStyle(imageDisplay, columns)}
        >
          {items.map(item => (
            <React.Fragment key={item.id}>
              {renderCard(item, ratios[item.id] || 0.78, updateRatio)}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

interface ReferenceInspectorShellProps {
  title: string;
  imageUrl?: string;
  onBack: () => void;
  notify: (message: string, type?: 'success' | 'error') => void;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

/** 左半屏内联详情检查器：覆盖在参考区内部，不遮挡右半屏成图和生成按钮。 */
export const ReferenceInspectorShell: React.FC<ReferenceInspectorShellProps> = ({
  title, imageUrl, onBack, notify, headerAction, children,
}) => {
  useLanguage();
  return (
    <div className="ref-inspector-enter flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-gray-200/80 pb-2.5 dark:border-gray-800">
        <div className="flex min-w-0 items-center gap-2">
          <BackButton onClick={onBack} className="mobile-touch" />
          <h3 className="truncate text-sm font-bold text-gray-900 dark:text-white" title={title}>{title}</h3>
        </div>
        {headerAction && <div className="flex shrink-0 items-center gap-2">{headerAction}</div>}
      </div>

      <div className="grid items-start gap-4 sm:grid-cols-[minmax(160px,220px)_minmax(0,1fr)]">
        <div className="appearance-media self-start overflow-hidden rounded-xl border border-gray-200/70 bg-black/5 dark:border-gray-800 dark:bg-black/30">
          {imageUrl ? (
            <ViewableImage
              src={imageUrl}
              alt={title}
              filename={`${title}.png`}
              notify={notify}
              className="max-h-[340px] w-full object-contain"
            />
          ) : (
            <div className="flex aspect-[3/4] items-center justify-center px-4 text-center text-xs text-gray-500">
              {t('仅编码')}
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-4">
          {children}
        </div>
      </div>
    </div>
  );
};

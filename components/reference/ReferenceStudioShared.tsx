import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive, Check, FolderKanban, FolderOpen, Layers, LayoutGrid, Palette, Pencil, Shirt,
  SlidersHorizontal, Sparkles, User, type LucideIcon,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { referenceFolderTree, type ReferenceModeKey } from '../../services/referenceFolders';
import type { useReferenceFolders } from '../../services/useReferenceFolders';
import {
  mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences,
} from '../../services/imageDisplayPreferences';
import { subscribeWindowEvent } from '../../services/sharedObservers';
import { ShortestColumnMasonry, useMasonryColumnCount } from '../ShortestColumnMasonry';
import { useImageRatios } from '../useImageRatios';
import { SmartImage } from '../SmartImage';
import { ViewableImage } from '../ImageLightbox';
import { ImageCardActions } from '../ImageCardActions';
import { IMAGE_CARD_ACTION_CLASS } from '../ImageShareActions';
import { BackButton } from '../DesignSystem';
import { REFERENCE_FOLDER_ALL, REFERENCE_FOLDER_NONE } from '../ReferenceFolderControls';
import { hasExposedModalOutside, isTopmostModal } from '../useModalA11y';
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
    <div className="ref-slider-row">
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

export type ReferenceGalleryColumns = 'auto' | 2 | 3 | 4 | 5 | 6;
export const REFERENCE_GALLERY_COLUMN_OPTIONS: readonly ReferenceGalleryColumns[] = ['auto', 2, 3, 4, 5, 6];

const REF_COLUMNS_STORAGE_KEY = 'nai_reference_gallery_columns';
const REF_COLUMNS_CHANGE_EVENT = 'nai-reference-gallery-columns-change';

const normalizeReferenceGalleryColumns = (raw: unknown): ReferenceGalleryColumns => {
  if (raw === 'auto') return 'auto';
  const num = typeof raw === 'number' ? raw : Number(raw);
  return num === 2 || num === 3 || num === 4 || num === 5 || num === 6 ? num : 'auto';
};

export const getReferenceGalleryColumns = (): ReferenceGalleryColumns => {
  try {
    return normalizeReferenceGalleryColumns(localStorage.getItem(REF_COLUMNS_STORAGE_KEY));
  } catch {
    return 'auto';
  }
};

export const setReferenceGalleryColumns = (next: ReferenceGalleryColumns) => {
  const normalized = normalizeReferenceGalleryColumns(next);
  try {
    localStorage.setItem(REF_COLUMNS_STORAGE_KEY, String(normalized));
  } catch {
    // 忽略配额或隐私模式写入失败
  }
  window.dispatchEvent(new CustomEvent(REF_COLUMNS_CHANGE_EVENT));
};

export const useReferenceGalleryColumns = (): [ReferenceGalleryColumns, (next: ReferenceGalleryColumns) => void] => {
  const [columns, setColumns] = useState<ReferenceGalleryColumns>(() => getReferenceGalleryColumns());
  useEffect(() => {
    const sync = () => setColumns(getReferenceGalleryColumns());
    window.addEventListener(REF_COLUMNS_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(REF_COLUMNS_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return [columns, setReferenceGalleryColumns];
};

interface ReferenceColumnsPickerProps {
  /** 与所在工具条按钮高度对齐：md 对应精准参考 h-7.5 rounded-xl，sm 对应氛围参考目录条 h-7 rounded-lg。 */
  size?: 'sm' | 'md';
}

/** 实验室参考面板就地列数切换器：精准参考与氛围参考共用本地偏好，支持自动与 2–6 列。 */
export const ReferenceColumnsPicker: React.FC<ReferenceColumnsPickerProps> = ({ size = 'md' }) => {
  useLanguage();
  const [columns, setColumns] = useReferenceGalleryColumns();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const triggerSizeClass = size === 'sm' ? 'h-7 rounded-lg px-2' : 'h-7.5 rounded-xl px-2';
  const activeCustom = columns !== 'auto';

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-label={t('每行显示数量')}
        aria-expanded={open}
        aria-haspopup="menu"
        title={activeCustom ? `${t('每行显示数量')} · ${t('{0} 列', [columns])}` : `${t('每行显示数量')} · ${t('自动')}`}
        className={`appearance-group inline-flex shrink-0 items-center gap-1 border text-xs font-semibold transition-colors ${triggerSizeClass} ${
          open || activeCustom
            ? 'border-indigo-400/80 bg-indigo-50/80 text-indigo-700 dark:border-indigo-500/60 dark:bg-indigo-950/50 dark:text-indigo-300'
            : 'border-gray-200/90 bg-white/85 text-gray-500 hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-400'
        }`}
      >
        <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="font-mono text-[11px] leading-none">{activeCustom ? columns : t('自动')}</span>
      </button>
      {open && (
        <div
          role="group"
          aria-label={t('每行显示数量')}
          className="appearance-panel absolute right-0 top-full z-40 mt-1.5 flex items-center gap-1 rounded-xl border border-gray-200/90 bg-white/95 p-1 shadow-lg backdrop-blur-md dark:border-gray-700/80 dark:bg-gray-900/95"
        >
          {REFERENCE_GALLERY_COLUMN_OPTIONS.map(option => {
            const selected = columns === option;
            return (
              <button
                key={String(option)}
                type="button"
                aria-pressed={selected}
                onClick={() => setColumns(option)}
                className={`inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                  selected
                    ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white'
                }`}
              >
                {option === 'auto' ? t('自动') : option}
              </button>
            );
          })}
        </div>
      )}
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
      <ReferenceColumnsPicker size="sm" />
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
              className="h-full w-full object-contain"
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

/** 与全站风格串/收藏库同构的参考画廊容器，默认自适应 3-4 列，支持就地指定 2-6 列。 */
export function ReferenceGalleryGrid<T extends { id: string }>({
  items, resetKey, ratioNamespace, renderCard,
}: ReferenceGalleryGridProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageDisplay = useMobileImageDisplayPreferences();
  const [columnPref] = useReferenceGalleryColumns();
  const [viewportWidth, setViewportWidth] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth));
  useEffect(() => subscribeWindowEvent('resize', () => {
    setViewportWidth(previous => (previous === window.innerWidth ? previous : window.innerWidth));
  }), []);
  const [ratios, updateRatio] = useImageRatios(ratioNamespace);
  // 自动模式下左半屏工作区卡宽下限 168px 并收敛上限；手动指定 2-6 列时尊重桌面选择，手机窄屏按比例封顶防挤压。
  const rawColumns = useMasonryColumnCount(imageDisplay, undefined, containerRef, 168, true);
  const columns = columnPref === 'auto'
    ? Math.min(rawColumns, 4)
    : viewportWidth < 480
      ? Math.min(columnPref, 3)
      : viewportWidth < 768
        ? Math.min(columnPref, 4)
        : columnPref;
  const compact = columns >= 5;

  const estimateHeight = (item: T, columnWidth: number) => {
    const ratio = ratios[item.id] || 0.78;
    return Math.round(columnWidth / ratio) + (compact ? 30 : 38);
  };

  return (
    <div ref={containerRef} className="ref-gallery-grid min-w-0" data-compact={compact ? 'true' : undefined}>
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
          className={`${mobileGalleryClassName(imageDisplay)}${columnPref === 'auto' ? ' workspace-card-grid' : ''}`}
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
  /** 顶栏名称就地编辑：失焦或回车即保存，避免顶栏与表单重复展示名称。 */
  onRename?: (nextName: string) => Promise<void>;
  notify: (message: string, type?: 'success' | 'error') => void;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

/** 左半屏内联详情检查器：覆盖在参考区内部，不遮挡右半屏成图和生成按钮。 */
export const ReferenceInspectorShell: React.FC<ReferenceInspectorShellProps> = ({
  title, imageUrl, onBack, onRename, notify, headerAction, children,
}) => {
  useLanguage();
  const inspectorRef = useRef<HTMLDivElement>(null);
  const cancellingRename = useRef(false);
  const [nameDraft, setNameDraft] = React.useState(title);
  const [renaming, setRenaming] = React.useState(false);

  React.useEffect(() => {
    setNameDraft(title);
  }, [title]);

  // 内联详情可嵌入漫画选择器，归档确认等上层弹窗优先消费 Esc。
  useEffect(() => {
    const back = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      const owner = inspectorRef.current?.closest<HTMLElement>('[aria-modal="true"]');
      if (owner ? !isTopmostModal(owner) : hasExposedModalOutside(inspectorRef.current)) return;
      event.preventDefault();
      onBack();
    };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [onBack]);

  const commitRename = async () => {
    if (cancellingRename.current || !onRename || renaming) return;
    const trimmed = nameDraft.trim();
    if (!trimmed) { setNameDraft(title); return; }
    if (trimmed === title) return;
    setRenaming(true);
    try {
      await onRename(trimmed);
    } catch (error: any) {
      setNameDraft(title);
      notify(error?.message || t('保存失败'), 'error');
    } finally {
      setRenaming(false);
    }
  };

  return (
    <div ref={inspectorRef} className="ref-inspector-enter flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-gray-200/80 pb-2.5 dark:border-gray-800">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <BackButton onClick={onBack} className="mobile-touch shrink-0" />
          <h3 className="sr-only">{title}</h3>
          {onRename ? (
            <div className="group/name relative flex min-w-0 flex-1 items-center">
              <input
                value={nameDraft}
                disabled={renaming}
                aria-label={t('名称')}
                onChange={event => setNameDraft(event.target.value)}
                onBlur={() => void commitRename()}
                onKeyDown={event => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Enter') event.currentTarget.blur();
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    // blur 会同步触发保存，此时 React 还没把输入框还原到原名。
                    cancellingRename.current = true;
                    setNameDraft(title);
                    event.currentTarget.blur();
                    cancellingRename.current = false;
                  }
                }}
                className="h-8 w-full min-w-0 truncate rounded-lg border border-transparent bg-transparent pl-2 pr-7 text-sm font-bold text-gray-900 outline-none transition-colors hover:border-gray-200/90 hover:bg-white/75 focus:border-indigo-500 focus:bg-white dark:text-white dark:hover:border-gray-700 dark:hover:bg-gray-900/70 dark:focus:bg-gray-900"
              />
              <Pencil className="pointer-events-none absolute right-2 h-3 w-3 text-gray-400 opacity-50 transition-opacity group-hover/name:opacity-100" aria-hidden="true" />
            </div>
          ) : (
            <span className="truncate text-sm font-bold text-gray-900 dark:text-white" title={title}>{title}</span>
          )}
        </div>
        {headerAction && <div className="flex shrink-0 items-center gap-1.5">{headerAction}</div>}
      </div>

      <div className="ref-inspector-grid">
        <div className="appearance-media ref-inspector-media self-start overflow-hidden rounded-xl border border-gray-200/70 bg-black/5 dark:border-gray-800 dark:bg-black/30">
          {imageUrl ? (
            <ViewableImage
              src={imageUrl}
              previewZIndex={2100}
              alt={title}
              filename={`${title}.png`}
              notify={notify}
              className="max-h-[320px] w-full object-contain"
            />
          ) : (
            <div className="flex aspect-[3/4] items-center justify-center px-4 text-center text-xs text-gray-500">
              {t('仅编码')}
            </div>
          )}
        </div>
        <div className="appearance-group min-w-0 divide-y divide-gray-100 rounded-2xl border border-gray-200/90 bg-white/90 px-3.5 py-3 dark:divide-gray-800/80 dark:border-gray-800 dark:bg-gray-900/80">
          {children}
        </div>
      </div>
    </div>
  );
};

interface InspectorDefaultsSectionProps {
  strength: number;
  fidelity?: number;
  strengthMin: number;
  strengthMax: number;
  fidelityMin?: number;
  fidelityMax?: number;
  allowUnboundedStrength?: boolean;
  onSave: (strength: number, fidelity?: number) => Promise<void>;
}

/** 详情内联默认参数滑轨：与模式/目录一致，拖动或输入后自动防抖保存，无冗余副标题与保存按钮。 */
export const InspectorDefaultsSection: React.FC<InspectorDefaultsSectionProps> = ({
  strength, fidelity, strengthMin, strengthMax, fidelityMin = -1, fidelityMax = 2,
  allowUnboundedStrength = false, onSave,
}) => {
  useLanguage();
  const fallbackStrength = allowUnboundedStrength ? 0.6 : 1;
  const safeStrength = Number.isFinite(strength) ? strength : fallbackStrength;
  const safeFidelity = fidelity === undefined ? undefined : (Number.isFinite(fidelity) ? fidelity : 1);
  const [curStrength, setCurStrength] = React.useState(safeStrength);
  const [curFidelity, setCurFidelity] = React.useState(safeFidelity);
  const [savedFlag, setSavedFlag] = React.useState(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSaveRef = React.useRef(onSave);
  onSaveRef.current = onSave;

  React.useEffect(() => { setCurStrength(safeStrength); }, [safeStrength]);
  React.useEffect(() => { setCurFidelity(safeFidelity); }, [safeFidelity]);
  React.useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
  }, []);

  const scheduleSave = (nextStrength: number, nextFidelity: number | undefined) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void onSaveRef.current(nextStrength, nextFidelity).then(() => {
        setSavedFlag(true);
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        savedTimerRef.current = setTimeout(() => setSavedFlag(false), 1200);
      }).catch(() => undefined);
    }, 320);
  };

  return (
    <div className="space-y-2 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-gray-700 dark:text-gray-200">{t('默认参数')}</span>
        {savedFlag && (
          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            <Check className="h-3 w-3" aria-hidden="true" />
            {t('已保存')}
          </span>
        )}
      </div>
      <StudioSlider
        label={t('强度')}
        ariaLabel={t('默认强度')}
        value={curStrength}
        min={allowUnboundedStrength ? Math.min(-1, curStrength) : strengthMin}
        max={allowUnboundedStrength ? Math.max(1, curStrength) : strengthMax}
        step={0.05}
        defaultValue={allowUnboundedStrength ? 0.6 : 1}
        allowUnboundedInput={allowUnboundedStrength}
        onChange={next => {
          setCurStrength(next);
          scheduleSave(next, curFidelity);
        }}
      />
      {curFidelity !== undefined && (
        <StudioSlider
          label={t('保真')}
          ariaLabel={t('默认保真度')}
          value={curFidelity}
          min={fidelityMin}
          max={fidelityMax}
          step={0.05}
          defaultValue={1}
          onChange={next => {
            setCurFidelity(next);
            scheduleSave(curStrength, next);
          }}
        />
      )}
    </div>
  );
};

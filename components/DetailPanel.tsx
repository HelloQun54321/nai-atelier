import { t } from '../services/i18n';
import React from 'react';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { BackButton, CloseButton, IconButton, IconLink } from './DesignSystem';
import { PressRevealSurface } from './PressRevealSurface';

/**
 * 图库详情层共享组件：统一"移动端/平板全屏覆盖 → lg 桌面右侧栏"的面板骨架。
 * 规范（各图库详情页一律遵守，见 docs/plans 统一方案）：
 * - 断点：lg(1024px) 起变侧栏；<1024px（手机与平板竖屏/窄窗口）为 fixed 覆盖层（配 aitag-split 网格）。
 * - 头部：h-14 固定高、底边框；返回钮仅在覆盖形态显示（lg:hidden）。
 * - 图片容器：圆角 2xl、max-h 62vh 基准（DetailImageStage）。
 * - 操作按钮一律使用 DesignSystem 的 ToolbarButton/ToolbarLink/IconButton。
 */

interface DetailSidePanelProps {
  open: boolean;
  title: string;
  /** 将作品标题接入安全模式的点击显示逻辑 */
  sensitiveTitle?: boolean;
  /** 标题下的副信息行（尺寸·页数·来源等）。支持传入元素，让来源外链以正文小字形式贴在作品编号旁。 */
  subInfo?: React.ReactNode;
  /** 原帖入口固定在标题栏，与作品身份相邻，不随正文滚出视野。 */
  sourceUrl?: string;
  headerActions?: React.ReactNode;
  onClose: () => void;
  /** 桌面端关闭按钮的可访问名称（默认「关闭」）。 */
  closeLabel?: string;
  /** 覆盖形态下的返回按钮（移动端历史层） */
  onBack?: () => void;
  /** 面板滚动容器 ref（部分页面用于缓存滚动位置） */
  bodyRef?: React.Ref<HTMLDivElement>;
  /** 面板滚动容器滚动事件 */
  onBodyScroll?: React.UIEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}

export const DetailSidePanel: React.FC<DetailSidePanelProps> = ({ open, title, sensitiveTitle = false, subInfo, sourceUrl, headerActions, onClose, closeLabel, onBack, bodyRef, onBodyScroll, children }) => (
  <aside
    data-safe-mode-work={sensitiveTitle ? 'true' : undefined}
    data-agent-page-scope={open ? 'detail' : undefined}
    data-agent-page-title={t("作品详情：{0}", [title])}
    aria-hidden={!open}
    className={`aitag-detail-panel appearance-surface ${open ? 'aitag-detail-panel--open flex' : 'aitag-detail-panel--closed hidden'} fixed inset-0 z-[1250] min-h-0 flex-col border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950 lg:static lg:z-auto lg:border-l`}
    aria-label={title}
  >
    <header className="flex min-h-14 flex-none items-center justify-between gap-2 border-b border-gray-200 px-4 pt-[env(safe-area-inset-top)] dark:border-gray-800 lg:h-14 lg:pt-0">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {onBack && <BackButton data-agent-action="browse" onClick={onBack} className="mobile-touch aitag-detail-back lg:hidden" />}
        <div className="min-w-0">
          <p data-safe-mode-title={sensitiveTitle ? 'true' : undefined} className="truncate text-sm font-bold">{title}</p>
          {subInfo && <p className="truncate text-micro text-gray-500 dark:text-gray-400">{subInfo}</p>}
        </div>
      </div>
      <div className="flex flex-none items-center gap-2">
        {sourceUrl && <IconLink label={t("查看原帖")} href={sourceUrl} target="_blank" rel="noreferrer"><ExternalLink /></IconLink>}
        {headerActions}
        <CloseButton data-agent-action="browse" label={closeLabel} onClick={onClose} className="aitag-detail-close hidden lg:inline-flex" />
      </div>
    </header>
    <div ref={bodyRef} onScroll={onBodyScroll} className="min-h-0 flex-1 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:pb-4">{children}</div>
  </aside>
);

interface DetailImageStageProps {
  pressResetKey?: React.Key;
  /** 可选翻页控件（多页作品单页浏览模式） */
  pager?: {
    page: number;
    count: number;
    onPrev: () => void;
    onNext: () => void;
  };
  children: React.ReactNode;
}

export const DetailImageStage: React.FC<DetailImageStageProps> = ({ pager, children, pressResetKey }) => (
  <div className="space-y-4">
    <PressRevealSurface pressResetKey={pressResetKey} touchActions="bar" className="group relative overflow-hidden rounded-2xl bg-black/5 dark:bg-black/30">{children}</PressRevealSurface>
    {pager && pager.count > 1 && (
      <div className="flex items-center justify-center gap-3">
        <IconButton data-agent-action="browse" label={t("上一页")} disabled={pager.page <= 0} onClick={pager.onPrev}><ChevronLeft /></IconButton>
        <span className="text-xs font-bold text-gray-500 dark:text-gray-400">{pager.page + 1} / {pager.count}</span>
        <IconButton data-agent-action="browse" label={t("下一页")} disabled={pager.page >= pager.count - 1} onClick={pager.onNext}><ChevronRight /></IconButton>
      </div>
    )}
  </div>
);

export interface TagChipDescriptor {
  label: string;
  onClick?: () => void;
}

/** 可点击 tag chip：点击通常触发同标签搜索。 */
export const TagChip: React.FC<TagChipDescriptor> = ({ label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className="appearance-group max-w-full break-words rounded-lg border border-gray-200 bg-white px-2 py-1 text-meta text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-default disabled:hover:border-gray-200 disabled:hover:text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-indigo-500 dark:hover:text-indigo-400 dark:disabled:hover:border-gray-700 dark:disabled:hover:text-gray-300"
  >
    {label}
  </button>
);

export const TagChipGroup: React.FC<{ chips: TagChipDescriptor[] }> = ({ chips }) => (
  <div className="flex flex-wrap gap-1.5">
    {chips.map(chip => <TagChip key={chip.label} {...chip} />)}
  </div>
);

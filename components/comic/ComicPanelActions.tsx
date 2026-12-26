import React from 'react';
import {
  ArrowDownFromLine, ArrowDownToLine, ArrowLeftFromLine, ArrowLeftToLine,
  ArrowRightFromLine, ArrowRightToLine, ArrowUpFromLine, ArrowUpToLine, ImagePlus,
} from 'lucide-react';
import { t } from '../../services/i18n';
import { getPageBleedEdges, type ComicSide, type ComicSides } from '../../services/comic/comicBleed.mjs';
import { getPanelWorldPoints } from '../../services/comic/comicGeometry';
import type { ComicPanel } from '../../services/comic/comicTypes';
import { COMIC_FIELD_LABEL_CLASS, ComicMiniIconButton } from './ComicInspectorShared';

export interface ComicPanelActionsProps {
  onSetPanelBleed?: (panelId: string, side: ComicSide, enabled: boolean) => void;
  onAddBreakout?: (panelId: string) => void;
}

export const ComicSideButtons: React.FC<{
  kind: 'bleed' | 'breakout';
  value: ComicSides;
  onChange: (side: ComicSide, enabled: boolean) => void;
  disabled?: boolean;
  menu?: boolean;
}> = ({ kind, value, onChange, disabled, menu }) => {
  const bleed = kind === 'bleed';
  const title = bleed ? t('出血') : t('破出方向');
  const directions = [
    ['top', bleed ? ArrowUpToLine : ArrowUpFromLine, bleed ? t('向上出血') : t('向上破出')],
    ['right', bleed ? ArrowRightToLine : ArrowRightFromLine, bleed ? t('向右出血') : t('向右破出')],
    ['bottom', bleed ? ArrowDownToLine : ArrowDownFromLine, bleed ? t('向下出血') : t('向下破出')],
    ['left', bleed ? ArrowLeftToLine : ArrowLeftFromLine, bleed ? t('向左出血') : t('向左破出')],
  ] as const;

  return (
    <div role="group" aria-label={title} className="inline-flex shrink-0 items-center justify-between gap-1.5">
      <span className={COMIC_FIELD_LABEL_CLASS}>{title}</span>
      <div className="flex gap-0.5">
        {directions.map(([side, Icon, label]) => (
          <ComicMiniIconButton
            key={side}
            label={label}
            active={!!value[side]}
            {...(menu ? { role: 'menuitemcheckbox', 'aria-checked': !!value[side] } : { 'aria-pressed': !!value[side] })}
            disabled={disabled}
            onClick={() => onChange(side, !value[side])}
            className="max-md:h-8 max-md:w-8"
          >
            <Icon aria-hidden="true" />
          </ComicMiniIconButton>
        ))}
      </div>
    </div>
  );
};

/** 属性面板与右键菜单共用同一套纸面方向和开关状态。 */
export const ComicPanelActions: React.FC<ComicPanelActionsProps & {
  panel: ComicPanel;
  pageW: number;
  pageH: number;
  menu?: boolean;
  generating?: boolean;
}> = ({ panel, pageW, pageH, onSetPanelBleed, onAddBreakout, menu, generating }) => {
  if (!onSetPanelBleed && !onAddBreakout) return null;
  return (
    <div className={menu
      ? 'flex flex-col gap-0.5 px-2 py-1'
      : 'flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-gray-200/60 px-3 py-1.5 dark:border-gray-800/60'}
    >
      {onSetPanelBleed && (
        <ComicSideButtons
          kind="bleed"
          menu={menu}
          value={getPageBleedEdges(getPanelWorldPoints(panel, pageW, pageH))}
          onChange={(side, enabled) => onSetPanelBleed(panel.id, side, enabled)}
          disabled={panel.locked}
        />
      )}
      {onAddBreakout && (
        <button
          type="button"
          role={menu ? 'menuitem' : undefined}
          aria-label={t('添加破格前景')}
          title={t('添加破格前景')}
          onClick={() => onAddBreakout(panel.id)}
          disabled={generating}
          className="inline-flex min-h-7 items-center gap-1.5 rounded-lg py-1 text-xs font-semibold text-indigo-700 hover:text-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nai-accent)] disabled:opacity-40 dark:text-indigo-300"
        >
          <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{menu ? t('添加破格前景') : t('破格前景')}</span>
        </button>
      )}
    </div>
  );
};

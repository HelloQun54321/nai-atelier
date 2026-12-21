import React from 'react';
import { t, useLanguage } from '../../services/i18n';
import type { ComicStudioPreferences } from '../../services/comic/comicTypes';
import { AnchoredToolbarPopover } from '../ToolbarPopover';

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-gray-100/70 dark:hover:bg-white/[0.04]"
  >
    <span className="text-xs font-medium text-gray-700 dark:text-gray-200">{label}</span>
    <span
      aria-hidden="true"
      className={`relative inline-flex h-5 w-9 flex-none items-center rounded-full transition-colors ${
        checked ? 'bg-indigo-600 dark:bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </span>
  </button>
);

interface ComicCanvasAssistPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  preferences: ComicStudioPreferences;
  snapEnabled?: boolean;
  onToggleSnap?: () => void;
  onUpdatePreferences: (patch: Partial<ComicStudioPreferences>) => void;
  onClose: () => void;
}

export const ComicCanvasAssistPopover: React.FC<ComicCanvasAssistPopoverProps> = ({
  anchorRef,
  preferences,
  snapEnabled = true,
  onToggleSnap,
  onUpdatePreferences,
  onClose,
}) => {
  useLanguage();
  return (
    <AnchoredToolbarPopover
      title={t('画布辅助')}
      anchorRef={anchorRef}
      allowMobile
      width={320}
      onClose={onClose}
    >
      <div className="space-y-0.5 text-xs">
        {onToggleSnap && (
          <ToggleRow
            label={t('边缘与网格吸附')}
            checked={snapEnabled}
            onChange={() => onToggleSnap()}
          />
        )}
        <ToggleRow
          label={t('页边距边界锁（出血格除外）')}
          checked={preferences.constrainToMargins}
          onChange={v => onUpdatePreferences({ constrainToMargins: v })}
        />
        <ToggleRow
          label={t('显示页边距虚线框')}
          checked={preferences.showMarginGuides}
          onChange={v => onUpdatePreferences({ showMarginGuides: v })}
        />
        <ToggleRow
          label={t('共享格缝联动推拉')}
          checked={preferences.linkedGutterResize}
          onChange={v => onUpdatePreferences({ linkedGutterResize: v })}
        />
        <ToggleRow
          label={t('允许自由扯顶点与旋转')}
          checked={preferences.allowFreeVertexEdit}
          onChange={v => onUpdatePreferences({ allowFreeVertexEdit: v })}
        />
      </div>
    </AnchoredToolbarPopover>
  );
};

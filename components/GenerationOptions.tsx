import React from 'react';
import { ChevronDown, Images } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import { ToolbarButton } from './DesignSystem';
import { ToolbarPopover } from './ToolbarPopover';
import { useSheetAction } from './MobileUI';

export interface GenerationOptionsAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

/** 主操作与设置分开触发。没有可生成内容时仍可先配好参数。 */
export const GenerationOptionsButton: React.FC<Partial<Pick<GenerationOptionsAction, 'label' | 'disabled'>> & {
  onClick: () => void;
  title?: string;
  expanded?: boolean;
  dockCount?: number;
  compact?: boolean;
}> = ({ label = '生成选项', title, disabled, expanded, onClick, dockCount, compact }) => {
  useLanguage();
  const dock = dockCount !== undefined;
  const size = dock ? '!h-11 !gap-0.5 !px-0.5 md:!gap-1 md:!px-1 tabular-nums'
    : compact ? '!px-0 !w-9 max-md:!w-11 min-h-[2.125rem] self-stretch'
      : '!h-auto min-h-10 !w-11 !px-0 rounded-full lg:rounded-xl self-stretch';
  return <ToolbarButton
    aria-label={t(label)}
    aria-description={dock ? t('{0} 张', [dockCount]) : undefined}
    title={title ?? t(label)}
    aria-haspopup="dialog"
    aria-expanded={expanded}
    disabled={disabled}
    className={`appearance-reading-surface mobile-touch min-w-0 shrink-0 justify-center ${size}`}
    onClick={onClick}
  >
    {dock && <>
      {dockCount < 100 && <Images aria-hidden="true" className="max-md:hidden" />}
      <span className={'truncate' + (dockCount >= 100 ? ' max-md:text-xs' : '')} title={t('{0} 张', [dockCount])}><span className={dockCount >= 1000 ? 'max-md:hidden' : undefined}>×</span>{dockCount}</span>
    </>}
    <ChevronDown aria-hidden="true" className={(dock ? '!h-3 !w-3 md:!h-3.5 md:!w-3.5' : 'h-4 w-4') + ' shrink-0 transition-transform' + (expanded ? ' rotate-180' : '')} />
  </ToolbarButton>;
};

type GenerationOptionsPopoverProps = Pick<React.ComponentProps<typeof ToolbarPopover>,
  'children' | 'disabled' | 'width' | 'above' | 'open' | 'onOpenChange' | 'zIndex' | 'anchorOverride'> & {
  label?: string;
  title?: string;
  compactButton?: boolean;
};

/** 桌面就近展开，手机由同一个底部面板接管返回键。 */
export const GenerationOptionsPopover: React.FC<GenerationOptionsPopoverProps> = ({
  label = '生成选项', title, compactButton, disabled, ...rest
}) => {
  useLanguage();
  return <ToolbarPopover {...rest} title={title ?? t(label)} initialFocus="container" className="flex items-stretch"
    renderTrigger={(open, toggle) => <GenerationOptionsButton label={label} compact={compactButton}
      expanded={open && !rest.anchorOverride} onClick={toggle} disabled={disabled} />} />;
};

/** 菜单内的低频生成操作留在原位，设置箭头与主按钮互为同级。 */
export const GenerationMenuRow: React.FC<{
  options?: GenerationOptionsAction;
  close: () => void;
  mobile: boolean;
  children: React.ReactNode;
}> = ({ options, close, mobile, children }) => {
  const closeThen = useSheetAction();
  if (!options) return children;
  return <div className="flex items-stretch gap-1 [&>button:first-child]:min-w-0 [&>button:first-child]:flex-1">
    {children}
    <GenerationOptionsButton compact {...options} onClick={() => {
      if (mobile && closeThen) closeThen(options.onClick);
      else { close(); options.onClick(); }
    }} />
  </div>;
};

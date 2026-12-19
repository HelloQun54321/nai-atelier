import React from 'react';
import { t, useLanguage } from '../services/i18n';
import type { PromptChain } from '../types';
import { StyleChainPickerDialog } from './StyleChainPickerDialog';

interface HistoryLinkChainDialogProps {
  open: boolean;
  count: number;
  currentChainId?: string;
  chains: PromptChain[];
  busy?: boolean;
  onSelect: (chain: PromptChain) => void | Promise<void>;
  onClose: () => void;
}

/** 将历史/实验室图片手动归并到已有风格串历史组（复用统一 StyleChainPickerDialog）。 */
export const HistoryLinkChainDialog: React.FC<HistoryLinkChainDialogProps> = ({
  open,
  count,
  currentChainId,
  chains,
  busy = false,
  onSelect,
  onClose,
}) => {
  useLanguage();
  const title = count > 1 ? t('将 {0} 张图片添加到风格串', [count]) : t('添加到风格串');
  return (
    <StyleChainPickerDialog
      open={open}
      title={title}
      chains={chains}
      currentChainId={currentChainId}
      busy={busy}
      zIndex={1350}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
};

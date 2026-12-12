import React, { useEffect, useMemo, useState } from 'react';
import { Check, Layers, LoaderCircle } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import type { PromptChain } from '../types';
import { CloseButton, ToolbarSearch } from './DesignSystem';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { SmartImage } from './SmartImage';
import { useMobileHistoryLayer } from './MobileUI';
import { isTopmostModal, useModalA11y } from './useModalA11y';
import { isPlaygroundChainId } from '../services/workspaceTabs';

interface HistoryLinkChainDialogProps {
  open: boolean;
  count: number;
  currentChainId?: string;
  chains: PromptChain[];
  busy?: boolean;
  onSelect: (chain: PromptChain) => void | Promise<void>;
  onClose: () => void;
}

/** 将历史/实验室图片手动归并到已有风格串历史组的共用选择器。 */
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
  const [query, setQuery] = useState('');
  const [pendingChainId, setPendingChainId] = useState<string | null>(null);
  const dialogRef = useModalA11y<HTMLDivElement>(open);

  useMobileHistoryLayer(open, onClose, 'modal');
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || busy || pendingChainId || !isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, dialogRef, onClose, open, pendingChainId]);

  const styleChains = useMemo(
    () => chains
      .filter(chain => (chain.type || 'style') === 'style' && !isPlaygroundChainId(chain.id))
      .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)),
    [chains],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return styleChains;
    return styleChains.filter(chain =>
      chain.name.toLocaleLowerCase().includes(needle)
      || (chain.tags || []).some(tag => tag.toLocaleLowerCase().includes(needle))
      || (chain.basePrompt || '').toLocaleLowerCase().includes(needle),
    );
  }, [query, styleChains]);

  if (!open) return null;

  const isWorking = busy || Boolean(pendingChainId);
  const title = count > 1 ? t('将 {0} 张图片添加到风格串', [count]) : t('添加到风格串');

  const handleChoose = async (chain: PromptChain) => {
    if (isWorking) return;
    setPendingChainId(chain.id);
    try {
      await onSelect(chain);
    } finally {
      setPendingChainId(null);
    }
  };

  return (
    <ImagePreviewPortal>
      <div
        className="fixed inset-0 z-[1350] flex items-center justify-center bg-black/55 p-4"
        onClick={() => { if (!isWorking) onClose(); }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="appearance-panel flex max-h-[82dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
          onClick={event => event.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
            <div className="flex min-w-0 items-center gap-2">
              <Layers className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
              <h3 className="truncate text-sm font-semibold text-gray-900 dark:text-white">{title}</h3>
            </div>
            <CloseButton onClick={() => { if (!isWorking) onClose(); }} label={t('关闭')} />
          </div>

          <div className="border-b border-gray-100 px-4 py-2.5 dark:border-gray-800/80">
            <ToolbarSearch
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={t('搜索风格串名称、标签或提示词…')}
              aria-label={t('搜索目标风格串')}
              containerClassName="w-full !max-w-none"
            />
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            {styleChains.length === 0 ? (
              <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                {t('还没有已保存的风格串，请先在实验室保存一条风格串')}
              </p>
            ) : filtered.length === 0 ? (
              <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                {t('没有匹配的风格串')}
              </p>
            ) : (
              <div className="space-y-1.5">
                {filtered.map(chain => {
                  const isCurrent = Boolean(currentChainId && chain.id === currentChainId);
                  const isPending = pendingChainId === chain.id;
                  return (
                    <button
                      key={chain.id}
                      type="button"
                      disabled={isWorking}
                      onClick={() => void handleChoose(chain)}
                      className={`mobile-touch flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-55 ${
                        isCurrent
                          ? 'border-indigo-400/70 bg-indigo-50/70 dark:border-indigo-500/60 dark:bg-indigo-950/35'
                          : 'border-gray-200/80 bg-white hover:border-indigo-400/70 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-indigo-500/50 dark:hover:bg-gray-800/70'
                      }`}
                    >
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-800">
                        {chain.previewImage ? (
                          <SmartImage
                            src={chain.previewImage}
                            thumbnailVariant="thumb-960"
                            alt={chain.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-gray-400">
                            <Layers className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{chain.name}</span>
                          {isCurrent && (
                            <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                              {t('当前所属')}
                            </span>
                          )}
                        </div>
                        {chain.tags && chain.tags.length > 0 && (
                          <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
                            {chain.tags.slice(0, 4).join(' · ')}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 text-gray-400 dark:text-gray-500">
                        {isPending ? (
                          <LoaderCircle className="h-4 w-4 animate-spin text-indigo-500" />
                        ) : isCurrent ? (
                          <Check className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </ImagePreviewPortal>
  );
};

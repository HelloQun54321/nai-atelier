import React, { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import type { CharacterParams, PromptChain } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import { compilePrompt } from '../../services/promptUtils';
import { characterSlotFromLibraryChain } from '../../services/promptLibraryEntries';
import { getCharacterParentRef } from '../../services/characterCopies';
import { ImagePreviewPortal } from '../ImagePreviewPortal';
import { SmartImage } from '../SmartImage';
import { InlineSpinner, PageSpinner, ToolbarSearch } from '../DesignSystem';
import { isTopmostModal, useModalA11y } from '../useModalA11y';

export type CharacterLibrarySlotPatch = Pick<
  CharacterParams,
  'prompt' | 'negativePrompt' | 'name' | 'sections' | 'sectionNegatives' | 'sectionMeta'
>;

export interface CharacterLibraryPickerDialogProps {
  chains: PromptChain[];
  chainsLoading?: boolean;
  chainsError?: string;
  onRetryChains?: () => void;
  onClose: () => void;
  onSelect: (character: CharacterLibrarySlotPatch) => void;
  /** 顶部附带的随机搭配入口（如整段模式的 PromptLibraryRandomButton 或分类模式的随机按钮） */
  randomAction?: React.ReactNode;
}

/** 整段编辑模式与分类编辑模式共用的「从角色库取用」弹窗。 */
export const CharacterLibraryPickerDialog: React.FC<CharacterLibraryPickerDialogProps> = ({
  chains,
  chainsLoading,
  chainsError,
  onRetryChains,
  onClose,
  onSelect,
  randomAction,
}) => {
  useLanguage();
  const [query, setQuery] = useState('');
  const ref = useModalA11y<HTMLDivElement>(true);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopmostModal(ref.current)) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, ref]);

  const characters = chains.filter(item => item.type === 'character');
  const needle = query.trim().toLocaleLowerCase();
  const shown = characters.filter(item => {
    if (!needle) return true;
    const compiled = compilePrompt(item, item.variableValues?.subject || '');
    const parent = getCharacterParentRef(item);
    return [item.name, item.description, item.basePrompt, item.negativePrompt, compiled, parent?.label, parent?.id, ...(item.tags || [])]
      .join(' ')
      .toLocaleLowerCase()
      .includes(needle);
  });

  return (
    <ImagePreviewPortal>
      <div
        className="ui-backdrop-enter fixed inset-0 z-[1250] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
        onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}
      >
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label={t('从角色库取用')}
          className="appearance-panel ui-modal-enter max-h-[min(80dvh,36rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-900"
          onClick={event => event.stopPropagation()}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">{t('从角色库取用')}</h2>
            <div className="flex items-center gap-1">
              {randomAction}
              <button type="button" onClick={onClose} className="mobile-touch rounded px-2 py-1 text-gray-500">
                {t('关闭')}
              </button>
            </div>
          </div>
          <ToolbarSearch
            autoFocus
            aria-label={t('搜索角色库角色')}
            placeholder={t('搜索角色名称、标签或提示词')}
            value={query}
            onChange={event => setQuery(event.target.value)}
            containerClassName="mb-3 md:max-w-none!"
          />
          <div className="space-y-2">
            {shown.map(item => {
              const parent = getCharacterParentRef(item);
              const parentName = parent?.label || parent?.id;
              return (
              <button
                key={item.id}
                type="button"
                onClick={() => { onSelect(characterSlotFromLibraryChain(item)); onClose(); }}
                className="mobile-touch flex w-full items-center gap-3 rounded-xl border border-gray-200 p-2 text-left hover:border-indigo-400 dark:border-gray-700 dark:hover:border-indigo-500"
              >
                {item.previewImage
                  ? <SmartImage src={item.previewImage} alt="" containerClassName="relative h-12 w-12 flex-none overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-800" className="h-full w-full object-cover" />
                  : <span className="flex h-12 w-12 flex-none items-center justify-center rounded-lg bg-gray-100 text-gray-500 dark:bg-gray-800"><UserRound className="h-5 w-5" /></span>}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <b className="truncate text-sm">{item.name}</b>
                    {parentName && (
                      <span className="flex-none rounded bg-indigo-50 px-1.5 py-0.5 text-micro font-medium text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300 truncate max-w-28" title={parentName}>
                        {parentName}
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-gray-500">{compilePrompt(item, item.variableValues?.subject || '')}</span>
                </span>
              </button>
              );
            })}
          </div>
          {chainsLoading && (characters.length ? <InlineSpinner className="w-full py-4" /> : <PageSpinner fill={false} className="py-8" />)}
          {!chainsLoading && chainsError && (
            <div role="alert" className="flex items-center justify-center gap-3 py-4 text-sm text-red-600">
              {t(chainsError)}
              {onRetryChains && (
                <button type="button" onClick={onRetryChains} className="mobile-touch rounded border border-current px-3 py-1">
                  {t('重试')}
                </button>
              )}
            </div>
          )}
          {!chainsLoading && !chainsError && characters.length === 0 && (
            <p className="py-10 text-center text-sm text-gray-500">{t('角色库中暂无自定义角色')}</p>
          )}
          {!chainsLoading && !chainsError && characters.length > 0 && shown.length === 0 && (
            <p className="py-10 text-center text-sm text-gray-500">{t('没有匹配的角色')}</p>
          )}
        </div>
      </div>
    </ImagePreviewPortal>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ToolbarButton } from '../DesignSystem';
import { StyleChainPickerField } from '../StyleChainPickerDialog';
import type { PromptChain } from '../../types';
import { t } from '../../services/i18n';
import {
  buildStyleWarningTagMap,
  detectStyleCharacterTags,
  inspectStyleCharacterTags,
  type StyleCharacterHit,
} from '../../services/comic/comicStyleGuard';
import type { ComicPageDraft } from '../../services/comic/comicTypes';
import { ComicReferenceField } from './ComicReferenceField';
import {
  COMIC_FIELD_LABEL_CLASS,
  ComicInspectorSection,
  ComicPromptField,
  type ComicInspectorTab,
  NEGATIVE_LIBRARY_FIELD,
  POSITIVE_LIBRARY_FIELD,
} from './ComicInspectorShared';

interface ComicInspectorStyleTabProps {
  draft: ComicPageDraft;
  chains: PromptChain[];
  lastGeneratedSeed?: number;
  notify?: (message: string, type?: 'success' | 'error') => void;
  onApplyStyleChain: (chain: PromptChain) => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onSelectTab: (tab: ComicInspectorTab) => void;
}

/** 漫画工作台步骤 1：全页画风设定（风格串与公共正/负面提示词）。 */
export const ComicInspectorStyleTab: React.FC<ComicInspectorStyleTabProps> = ({
  draft,
  chains,
  notify,
  onApplyStyleChain,
  onUpdateDraft,
  onSelectTab,
}) => {
  const syncStyleHits = useMemo(() => detectStyleCharacterTags(draft.globalBasePrompt), [draft.globalBasePrompt]);
  const [dictStyleHits, setDictStyleHits] = useState<{ prompt: string; hits: StyleCharacterHit[] } | null>(null);

  useEffect(() => {
    const prompt = draft.globalBasePrompt;
    if (!prompt.trim()) {
      setDictStyleHits(null);
      return;
    }
    let cancelled = false;
    void inspectStyleCharacterTags(prompt).then(hits => {
      if (!cancelled) setDictStyleHits({ prompt, hits });
    });
    return () => { cancelled = true; };
  }, [draft.globalBasePrompt]);

  const styleCharacterHits = dictStyleHits?.prompt === draft.globalBasePrompt ? dictStyleHits.hits : syncStyleHits;
  const styleWarningMap = useMemo(() => buildStyleWarningTagMap(styleCharacterHits), [styleCharacterHits]);

  const boundStyleChain = useMemo(
    () => draft.styleChainId ? chains.find(item => item.id === draft.styleChainId) : undefined,
    [chains, draft.styleChainId],
  );

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto text-xs">
        <ComicInspectorSection title={t('风格')}>
          <StyleChainPickerField
            selectedChain={boundStyleChain}
            chains={chains}
            placeholder="从风格串选择画风…"
            title="选择风格串"
            zIndex={1380}
            onSelect={onApplyStyleChain}
            onClear={() => onUpdateDraft(cur => ({ ...cur, styleChainId: undefined }), true)}
          />

          <ComicReferenceField draft={draft} notify={notify} onUpdateDraft={onUpdateDraft} />

          <div className="flex items-center gap-2">
            <span className={COMIC_FIELD_LABEL_CLASS}>{t('正面词')}</span>
            {draft.globalBasePrompt.trim() ? (
              <span aria-hidden="true" data-prompt-presence="positive" className="inline-block h-1.5 w-1.5 rounded-full bg-indigo-500" />
            ) : undefined}
          </div>

          <ComicPromptField
            label={t('全页公共画风提示词')}
            rows={3}
            hideHeader
            hideToolbarActions
            libraryField={POSITIVE_LIBRARY_FIELD}
            warningTags={styleWarningMap}
            value={draft.globalBasePrompt}
            onChange={val => onUpdateDraft(cur => ({ ...cur, globalBasePrompt: val }), false)}
            placeholder={t('输入画师串与全页统一画风')}
          />
        </ComicInspectorSection>

        <ComicInspectorSection
          title={t('负面词')}
          meta={draft.globalNegativePrompt.trim()
            ? <span aria-hidden="true" data-prompt-presence="negative" className="inline-block h-1.5 w-1.5 rounded-full bg-indigo-500" />
            : undefined}
          collapsible
        >
          <ComicPromptField
            label={t('全页公共负面词')}
            hideHeader
            hideToolbarActions
            rows={2}
            compact
            libraryField={NEGATIVE_LIBRARY_FIELD}
            value={draft.globalNegativePrompt}
            onChange={val => onUpdateDraft(cur => ({ ...cur, globalNegativePrompt: val }), false)}
            placeholder={t('全页公共排除词')}
          />
        </ComicInspectorSection>
      </div>

      <div className="flex-none border-t border-gray-200/70 bg-white px-4 py-3 dark:border-gray-800/70 dark:bg-gray-900">
        <ToolbarButton
          tone="primary"
          onClick={() => onSelectTab('panel')}
          className="h-11 w-full"
        >
          <span>{t('下一步：分镜')}</span>
          <ArrowRight aria-hidden="true" />
        </ToolbarButton>
      </div>
    </>
  );
};

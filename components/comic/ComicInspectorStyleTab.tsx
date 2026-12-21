import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookmarkPlus, BookOpen, Copy, Eraser, MoreVertical, RotateCcw } from 'lucide-react';
import { ToolbarButton } from '../DesignSystem';
import { PromptLibraryChooser, PromptLibrarySaveDialog, usePromptLibrary } from '../PromptLibraryAccess';
import { StyleChainPickerField } from '../StyleChainPickerDialog';
import { AnchoredToolbarPopover, TOOLBAR_MENU_CLASS } from '../ToolbarPopover';
import type { PromptChain } from '../../types';
import { t } from '../../services/i18n';
import {
  buildStyleWarningTagMap,
  detectStyleCharacterTags,
  inspectStyleCharacterTags,
  type StyleCharacterHit,
} from '../../services/comic/comicStyleGuard';
import type { ComicPageDraft } from '../../services/comic/comicTypes';
import type { PromptTidyOptions } from '../PromptTidyActions';
import {
  ComicInspectorSection,
  ComicMiniIconButton,
  ComicPromptField,
  type ComicInspectorTab,
  NEGATIVE_LIBRARY_FIELD,
  POSITIVE_LIBRARY_FIELD,
} from './ComicInspectorShared';

interface ComicInspectorStyleTabProps {
  draft: ComicPageDraft;
  chains: PromptChain[];
  lastGeneratedSeed?: number;
  promptTidyOption?: PromptTidyOptions;
  copyPrompt: (value: string, label: string) => void;
  onApplyStyleChain: (chain: PromptChain) => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onSelectTab: (tab: ComicInspectorTab) => void;
}

/** 漫画工作台步骤 1：全页画风设定（风格串与公共正/负面提示词）。 */
export const ComicInspectorStyleTab: React.FC<ComicInspectorStyleTabProps> = ({
  draft,
  chains,
  promptTidyOption,
  copyPrompt,
  onApplyStyleChain,
  onUpdateDraft,
  onSelectTab,
}) => {
  const personalLibrary = usePromptLibrary();
  const [promptMenuOpen, setPromptMenuOpen] = useState(false);
  const [libraryChooserOpen, setLibraryChooserOpen] = useState(false);
  const [librarySaveOpen, setLibrarySaveOpen] = useState(false);
  const [clearedPromptBackup, setClearedPromptBackup] = useState<string | null>(null);
  const promptMenuBtnRef = useRef<HTMLButtonElement>(null);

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
        <ComicInspectorSection
          title={t('风格')}
          meta={draft.globalBasePrompt.trim()
            ? <span aria-hidden="true" data-prompt-presence="positive" className="inline-block h-1.5 w-1.5 rounded-full bg-indigo-500" />
            : undefined}
          actions={(
            <>
              <ComicMiniIconButton
                label={t('插入提示词库')}
                disabled={!personalLibrary}
                onClick={() => setLibraryChooserOpen(true)}
              >
                <BookOpen />
              </ComicMiniIconButton>
              <ComicMiniIconButton
                label={t('复制全页公共画风提示词')}
                onClick={() => copyPrompt(draft.globalBasePrompt, t('全页公共画风提示词'))}
              >
                <Copy />
              </ComicMiniIconButton>
              <ComicMiniIconButton
                ref={promptMenuBtnRef}
                label={t('风格更多操作')}
                aria-haspopup="menu"
                aria-expanded={promptMenuOpen}
                active={promptMenuOpen}
                onClick={() => setPromptMenuOpen(open => !open)}
              >
                <MoreVertical />
              </ComicMiniIconButton>
            </>
          )}
        >
          <StyleChainPickerField
            selectedChain={boundStyleChain}
            chains={chains}
            placeholder="从风格串选择画风…"
            title="选择风格串"
            zIndex={1380}
            onSelect={onApplyStyleChain}
            onClear={() => onUpdateDraft(cur => ({ ...cur, styleChainId: undefined }), true)}
          />

          <ComicPromptField
            label={t('全页公共画风提示词')}
            rows={3}
            hideHeader
            hideToolbarActions
            libraryField={POSITIVE_LIBRARY_FIELD}
            promptTidy={promptTidyOption}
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
            rows={2}
            compact
            libraryField={NEGATIVE_LIBRARY_FIELD}
            value={draft.globalNegativePrompt}
            onChange={val => onUpdateDraft(cur => ({ ...cur, globalNegativePrompt: val }), false)}
            onCopy={copyPrompt}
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

      {promptMenuOpen && (
        <AnchoredToolbarPopover
          anchorRef={promptMenuBtnRef}
          title={t('风格操作')}
          width={180}
          compact
          onClose={() => setPromptMenuOpen(false)}
        >
          {personalLibrary && (
            <button
              type="button"
              disabled={!draft.globalBasePrompt.trim()}
              className={`${TOOLBAR_MENU_CLASS} disabled:opacity-40`}
              onClick={() => { setPromptMenuOpen(false); setLibrarySaveOpen(true); }}
            >
              <BookmarkPlus aria-hidden="true" />
              <span>{t('保存到提示词库')}</span>
            </button>
          )}
          {clearedPromptBackup !== null ? (
            <button
              type="button"
              className={TOOLBAR_MENU_CLASS}
              onClick={() => {
                onUpdateDraft(cur => ({ ...cur, globalBasePrompt: clearedPromptBackup }), true);
                setClearedPromptBackup(null);
                setPromptMenuOpen(false);
              }}
            >
              <RotateCcw aria-hidden="true" />
              <span>{t('撤销清空')}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!draft.globalBasePrompt.trim()}
              className={`${TOOLBAR_MENU_CLASS} disabled:opacity-40`}
              onClick={() => {
                setClearedPromptBackup(draft.globalBasePrompt);
                onUpdateDraft(cur => ({ ...cur, globalBasePrompt: '' }), true);
                setPromptMenuOpen(false);
              }}
            >
              <Eraser aria-hidden="true" />
              <span>{t('清空')}</span>
            </button>
          )}
        </AnchoredToolbarPopover>
      )}

      {libraryChooserOpen && personalLibrary && (
        <PromptLibraryChooser
          value={draft.globalBasePrompt}
          field={POSITIVE_LIBRARY_FIELD}
          onText={next => onUpdateDraft(cur => ({ ...cur, globalBasePrompt: next }), true)}
          onClose={() => setLibraryChooserOpen(false)}
        />
      )}

      {librarySaveOpen && personalLibrary && (
        <PromptLibrarySaveDialog
          text={draft.globalBasePrompt}
          field={POSITIVE_LIBRARY_FIELD}
          onClose={() => setLibrarySaveOpen(false)}
        />
      )}
    </>
  );
};

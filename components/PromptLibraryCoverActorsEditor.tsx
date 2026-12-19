import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2, UserRound, UserRoundSearch, X } from 'lucide-react';
import type { CharacterParams, PromptChain } from '../types';
import { t, useLanguage } from '../services/i18n';
import { createUuid } from '../services/id';
import { bilingualOf } from '../services/contentRoll';
import { compileCharacterContent, hasCharacterSections } from '../services/characterPrompts';
import { characterSlotFromLibraryChain } from '../services/promptLibraryEntries';
import {
  getPromptLibraryDescendantIds,
  getPromptLibraryEntryDirectoryIds,
  isPromptLibraryFragmentEntry,
  type PromptLibraryTreeState,
} from '../services/promptLibraryDirectories';
import { getEntryPurposes } from '../services/promptPurposes.mjs';
import { InlineSpinner, ToolbarSearch } from './DesignSystem';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useMobileHistoryLayer } from './MobileUI';
import { usePromptLibrary } from './PromptLibraryAccess';
import { ImageActivityContext, SmartImage } from './SmartImage';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import { isTopmostModal, useModalA11y } from './useModalA11y';

export type CoverSceneMode = 'empty' | 'with-lead';

/** 兼容别名：复用主仓 NAIParams.characters 的 CharacterParams 结构。 */
export type CharacterPrompt = CharacterParams;

export interface PromptLibraryCoverActorsEditorProps {
  autoAdaptByPurpose: boolean;
  sceneCoverMode: CoverSceneMode;
  characters: CharacterPrompt[];
  /** 兼容旧模板：若 characters 为空且 legacyCharacterPrompt 非空，界面自动回显为角色 1（主角），一旦编辑即产出规范 characters 数组并清空旧字段。 */
  legacyCharacterPrompt?: string;
  maxCharacters?: number; // 默认 6
  disabled?: boolean;
  onChange: (patch: {
    autoAdaptByPurpose?: boolean;
    sceneCoverMode?: CoverSceneMode;
    characters?: CharacterPrompt[];
    clearLegacyCharacterPrompt?: boolean;
  }) => void;
}

interface PickedActorPayload {
  name: string;
  prompt: string;
  negativePrompt: string;
}

type PickerTab = 'fragments' | 'characters';

const createBlankCoverActor = (id = createUuid()): CharacterPrompt => ({
  id,
  prompt: '',
  enabled: true,
  x: 0.5,
  y: 0.5,
});

const readActorText = (actor: CharacterPrompt): { prompt: string; negativePrompt: string } => {
  if (hasCharacterSections(actor)) {
    const compiled = compileCharacterContent(actor);
    return { prompt: compiled.prompt || '', negativePrompt: compiled.negativePrompt || '' };
  }
  return {
    prompt: actor.prompt || '',
    negativePrompt: actor.negativePrompt || '',
  };
};

const normalizeActorForWrite = (actor: CharacterPrompt): CharacterPrompt => {
  const { prompt, negativePrompt } = readActorText(actor);
  return {
    id: actor.id || createUuid(),
    ...(actor.name?.trim() ? { name: actor.name.trim() } : {}),
    enabled: actor.enabled !== false,
    prompt,
    ...(negativePrompt ? { negativePrompt } : {}),
    x: Number.isFinite(actor.x) ? actor.x : 0.5,
    y: Number.isFinite(actor.y) ? actor.y : 0.5,
  };
};

const isNegativeOnlyFragment = (item: PromptChain): boolean => {
  const params = item.params as unknown as Record<string, unknown> | undefined;
  return params?._promptLibraryPolarity === 'negative';
};

const isPersonAppearanceFragment = (item: PromptChain, directories?: PromptLibraryTreeState): boolean => {
  if (!isPromptLibraryFragmentEntry(item)) return false;
  if (getEntryPurposes(item, directories).includes('appearance')) return true;
  if (item.type === 'appearance') return true;
  const params = item.params as unknown as Record<string, unknown> | undefined;
  const rawDirIds = Array.isArray(params?._promptLibraryDirectoryIds)
    ? params._promptLibraryDirectoryIds.filter((id): id is string => typeof id === 'string')
    : [];
  if (directories) {
    const appearanceDirIds = new Set(getPromptLibraryDescendantIds(directories, 'person-appearance'));
    appearanceDirIds.add('person-appearance');
    const resolvedIds = getPromptLibraryEntryDirectoryIds(item, directories);
    if (resolvedIds.some(id => appearanceDirIds.has(id))) return true;
  }
  return rawDirIds.some(id => id === 'person-appearance' || id === 'person-identity');
};

const extractCharacterPayload = (item: PromptChain): PickedActorPayload => {
  const slot = characterSlotFromLibraryChain(item);
  const compiled = compileCharacterContent({
    id: item.id,
    prompt: slot.prompt || '',
    negativePrompt: slot.negativePrompt || '',
    x: 0.5,
    y: 0.5,
    sections: slot.sections,
    sectionNegatives: slot.sectionNegatives,
  });
  return {
    name: item.name?.trim() || '',
    prompt: (compiled.prompt || String(item.basePrompt || '')).trim(),
    negativePrompt: (compiled.negativePrompt || String(item.negativePrompt || '')).trim(),
  };
};

const extractFragmentPayload = (item: PromptChain): PickedActorPayload => ({
  name: item.name?.trim() || '',
  prompt: String(item.basePrompt || '').trim(),
  negativePrompt: String(item.negativePrompt || '').trim(),
});

const buildFragmentSearchText = (item: PromptChain): string => [
  item.name,
  bilingualOf(item),
  item.description,
  item.basePrompt,
  item.negativePrompt,
  ...(item.tags || []),
]
  .filter(Boolean)
  .join('\n')
  .toLocaleLowerCase();

const buildCharacterSearchText = (item: PromptChain, compiledPrompt: string): string => [
  item.name,
  item.description,
  item.basePrompt,
  item.negativePrompt,
  compiledPrompt,
  ...(item.tags || []),
]
  .filter(Boolean)
  .join('\n')
  .toLocaleLowerCase();

const sortByRecent = (a: PromptChain, b: PromptChain) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0);

interface CoverActorPickerModalProps {
  slotLabel: string;
  onSelect: (payload: PickedActorPayload) => void;
  onClose: () => void;
}

const CoverActorPickerModal: React.FC<CoverActorPickerModalProps> = ({ slotLabel, onSelect, onClose }) => {
  useLanguage();
  const pageActive = useContext(ImageActivityContext);
  const library = usePromptLibrary();
  const dialogRef = useModalA11y<HTMLDivElement>(pageActive);
  const [tab, setTab] = useState<PickerTab>('fragments');
  const [query, setQuery] = useState('');
  const [showAllFragments, setShowAllFragments] = useState(false);

  const close = useMobileHistoryLayer(pageActive, () => {
    onClose();
    return true;
  }, 'cover-actor-picker');

  useEffect(() => {
    if (!pageActive) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopmostModal(dialogRef.current)) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [close, dialogRef, pageActive]);

  const chains = library?.chains || [];
  const directories = library?.directories;
  const needle = query.trim().toLocaleLowerCase();

  const { personFragments, otherFragments } = useMemo(() => {
    const person: PromptChain[] = [];
    const other: PromptChain[] = [];
    for (const item of chains) {
      if (!isPromptLibraryFragmentEntry(item) || isNegativeOnlyFragment(item)) continue;
      if (!String(item.basePrompt || '').trim()) continue;
      if (isPersonAppearanceFragment(item, directories)) person.push(item);
      else other.push(item);
    }
    person.sort(sortByRecent);
    other.sort(sortByRecent);
    return { personFragments: person, otherFragments: other };
  }, [chains, directories]);

  const visibleFragments = useMemo(() => {
    if (needle) {
      return [
        ...personFragments.filter(item => buildFragmentSearchText(item).includes(needle)),
        ...otherFragments.filter(item => buildFragmentSearchText(item).includes(needle)),
      ];
    }
    if (personFragments.length > 0 && !showAllFragments) return personFragments;
    return [...personFragments, ...otherFragments];
  }, [needle, otherFragments, personFragments, showAllFragments]);

  const characterItems = useMemo(() => {
    const list = chains
      .filter(item => item.type === 'character')
      .sort(sortByRecent)
      .map(item => ({ item, payload: extractCharacterPayload(item) }));
    if (!needle) return list;
    return list.filter(({ item, payload }) => buildCharacterSearchText(item, payload.prompt).includes(needle));
  }, [chains, needle]);

  const totalFragmentCount = personFragments.length + otherFragments.length;
  const totalCharacterCount = useMemo(
    () => chains.reduce((count, item) => count + (item.type === 'character' ? 1 : 0), 0),
    [chains],
  );

  return (
    <ImagePreviewPortal>
      <div
        hidden={!pageActive}
        className={pageActive ? 'fixed inset-0 z-[1400] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm' : 'hidden'}
        onMouseDown={event => {
          if (pageActive && event.target === event.currentTarget && isTopmostModal(dialogRef.current)) close();
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('载入角色')}
          className="appearance-panel flex max-h-[min(36rem,85dvh)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
          onClick={event => event.stopPropagation()}
        >
          <header className="flex flex-none items-center justify-between gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="truncate text-sm font-bold text-gray-900 dark:text-white">{t('载入角色')}</h3>
              <span className="shrink-0 rounded-md bg-gray-100 px-1.5 py-0.5 text-micro font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                {slotLabel}
              </span>
            </div>
            <button
              type="button"
              aria-label={t('关闭')}
              onClick={close}
              className="mobile-touch rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <div className="flex flex-none flex-col gap-2.5 border-b border-gray-100 px-4 py-2.5 dark:border-gray-800">
            <div role="tablist" aria-label={t('角色来源')} className="inline-flex w-full rounded-xl bg-gray-100 p-1 dark:bg-gray-800/80">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'fragments'}
                onClick={() => setTab('fragments')}
                className={`mobile-touch flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === 'fragments'
                    ? 'bg-white text-indigo-700 shadow-xs dark:bg-gray-900 dark:text-indigo-300'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
                }`}
              >
                {t('人物片段')}
                {personFragments.length > 0 && (
                  <span className="ml-1 text-micro opacity-70">{personFragments.length}</span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'characters'}
                onClick={() => setTab('characters')}
                className={`mobile-touch flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === 'characters'
                    ? 'bg-white text-indigo-700 shadow-xs dark:bg-gray-900 dark:text-indigo-300'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
                }`}
              >
                {t('角色库')}
                {totalCharacterCount > 0 && (
                  <span className="ml-1 text-micro opacity-70">{totalCharacterCount}</span>
                )}
              </button>
            </div>
            <ToolbarSearch
              autoFocus
              aria-label={t('搜索角色或片段')}
              placeholder={tab === 'fragments' ? t('搜索名称、双语或正文…') : t('搜索角色名称或提示词…')}
              value={query}
              onChange={event => setQuery(event.target.value)}
              containerClassName="md:max-w-none!"
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {library?.chainsLoading && chains.length === 0 ? (
              <div className="flex justify-center py-8">
                <InlineSpinner label={t('加载中…')} />
              </div>
            ) : library?.chainsError && chains.length === 0 ? (
              <div role="alert" className="flex items-center justify-center gap-2 py-8 text-xs text-red-600 dark:text-red-300">
                <span>{t(library.chainsError)}</span>
                {library.onRetryChains && (
                  <button
                    type="button"
                    onClick={library.onRetryChains}
                    className="mobile-touch rounded border border-current px-2.5 py-1"
                  >
                    {t('重试')}
                  </button>
                )}
              </div>
            ) : tab === 'fragments' ? (
              visibleFragments.length > 0 ? (
                <div className="space-y-2">
                  {visibleFragments.map(item => {
                    const bilingual = bilingualOf(item).trim();
                    const previewPrompt = String(item.basePrompt || '').trim();
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelect(extractFragmentPayload(item));
                          close();
                        }}
                        className="mobile-touch flex w-full items-start gap-2.5 rounded-xl border border-gray-200 bg-white p-2.5 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-gray-700/90 dark:bg-gray-900/60 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/20"
                      >
                        {item.previewImage && (
                          <SmartImage
                            src={item.previewImage}
                            alt=""
                            containerClassName="relative h-12 w-12 flex-none overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-800"
                            className="h-full w-full object-cover"
                          />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                            {item.name}
                          </span>
                          {bilingual ? (
                            <>
                              <span className="mt-0.5 block line-clamp-1 text-xs text-gray-600 dark:text-gray-300">
                                {bilingual}
                              </span>
                              <span className="mt-0.5 block line-clamp-2 break-words font-mono text-micro text-gray-400 dark:text-gray-500">
                                {previewPrompt}
                              </span>
                            </>
                          ) : (
                            <span className="mt-0.5 block line-clamp-2 break-words font-mono text-xs text-gray-500 dark:text-gray-400">
                              {previewPrompt}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                  {!needle && personFragments.length > 0 && otherFragments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllFragments(prev => !prev)}
                      className="mobile-touch w-full rounded-lg py-1.5 text-center text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    >
                      {showAllFragments
                        ? t('仅看人物片段')
                        : t('展开其余片段（{0}）', [otherFragments.length])}
                    </button>
                  )}
                </div>
              ) : (
                <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">
                  {totalFragmentCount === 0 ? t('暂无人物片段') : t('没有匹配的片段')}
                </p>
              )
            ) : characterItems.length > 0 ? (
              <div className="space-y-2">
                {characterItems.map(({ item, payload }) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(payload);
                      close();
                    }}
                    className="mobile-touch flex w-full items-center gap-2.5 rounded-xl border border-gray-200 bg-white p-2.5 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-gray-700/90 dark:bg-gray-900/60 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/20"
                  >
                    {item.previewImage ? (
                      <SmartImage
                        src={item.previewImage}
                        alt=""
                        containerClassName="relative h-12 w-12 flex-none overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-800"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-12 w-12 flex-none items-center justify-center rounded-lg bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500">
                        <UserRound className="h-5 w-5" aria-hidden="true" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                        {item.name}
                      </span>
                      <span className="mt-0.5 block line-clamp-2 break-words font-mono text-xs text-gray-500 dark:text-gray-400">
                        {payload.prompt}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-gray-400 dark:text-gray-500">
                {totalCharacterCount === 0 ? t('角色库暂无条目') : t('没有匹配的角色')}
              </p>
            )}
          </div>
        </div>
      </div>
    </ImagePreviewPortal>
  );
};

export const PromptLibraryCoverActorsEditor: React.FC<PromptLibraryCoverActorsEditorProps> = ({
  autoAdaptByPurpose,
  sceneCoverMode,
  characters,
  legacyCharacterPrompt,
  maxCharacters = 6,
  disabled = false,
  onChange,
}) => {
  useLanguage();
  const limit = Math.max(1, maxCharacters);
  const fallbackLeadIdRef = useRef<string>(characters[0]?.id || createUuid());
  if (characters.length > 0 && characters[0].id) {
    fallbackLeadIdRef.current = characters[0].id;
  }

  const [openNegativeIds, setOpenNegativeIds] = useState<Record<string, boolean>>({});
  const [pickerSlotIndex, setPickerSlotIndex] = useState<number | null>(null);

  const hasLegacyText = Boolean(legacyCharacterPrompt && legacyCharacterPrompt.trim());
  const displayCharacters = useMemo<CharacterPrompt[]>(() => {
    if (characters.length > 0) return characters;
    return [{
      ...createBlankCoverActor(fallbackLeadIdRef.current),
      prompt: hasLegacyText ? legacyCharacterPrompt! : '',
    }];
  }, [characters, hasLegacyText, legacyCharacterPrompt]);

  const emitCharacters = (next: CharacterPrompt[]) => {
    onChange({
      characters: next,
      ...(legacyCharacterPrompt ? { clearLegacyCharacterPrompt: true } : {}),
    });
  };

  const materializeList = () => displayCharacters.map(normalizeActorForWrite);

  const handlePromptChange = (index: number, nextPrompt: string) => {
    if (disabled) return;
    const next = materializeList();
    const current = next[index];
    if (!current) return;
    const updated: CharacterPrompt = {
      ...current,
      prompt: nextPrompt,
    };
    next[index] = updated;
    if (next.length === 1 && !nextPrompt.trim() && !(updated.negativePrompt || '').trim() && !updated.name?.trim()) {
      emitCharacters([]);
      return;
    }
    emitCharacters(next);
  };

  const handleNegativeChange = (index: number, nextNegative: string) => {
    if (disabled) return;
    const next = materializeList();
    const current = next[index];
    if (!current) return;
    setOpenNegativeIds(prev => (prev[current.id] === undefined ? { ...prev, [current.id]: true } : prev));
    const updated: CharacterPrompt = { ...current };
    if (nextNegative) updated.negativePrompt = nextNegative;
    else delete updated.negativePrompt;
    next[index] = updated;
    if (next.length === 1 && !updated.prompt.trim() && !nextNegative.trim() && !updated.name?.trim()) {
      emitCharacters([]);
      return;
    }
    emitCharacters(next);
  };

  const handleAddPartner = () => {
    if (disabled || displayCharacters.length >= limit) return;
    const next = [...materializeList(), createBlankCoverActor()];
    emitCharacters(next);
  };

  const handleRemoveOrClear = (index: number) => {
    if (disabled) return;
    const current = displayCharacters[index];
    if (!current) return;
    if (displayCharacters.length <= 1) {
      setOpenNegativeIds(prev => {
        if (!(current.id in prev)) return prev;
        const copy = { ...prev };
        delete copy[current.id];
        return copy;
      });
      emitCharacters([]);
      return;
    }
    const next = materializeList().filter((_, idx) => idx !== index);
    emitCharacters(next);
  };

  const handlePickActor = (index: number, payload: PickedActorPayload) => {
    if (disabled) return;
    const next = materializeList();
    const current = next[index];
    if (!current) return;
    const updated: CharacterPrompt = {
      ...current,
      prompt: payload.prompt,
      ...(payload.name ? { name: payload.name } : {}),
    };
    if (!payload.name) delete updated.name;
    if (payload.negativePrompt) {
      updated.negativePrompt = payload.negativePrompt;
      setOpenNegativeIds(prev => ({ ...prev, [updated.id]: true }));
    } else {
      delete updated.negativePrompt;
    }
    next[index] = updated;
    emitCharacters(next);
  };

  const slotLabelOf = (index: number) => (index === 0 ? t('主角') : t('搭档 {0}', [index + 1]));

  return (
    <div className="space-y-3">
      {/* 顶部紧凑适配控制条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50/80 px-3 py-2 dark:border-gray-700/80 dark:bg-gray-900/60">
        <button
          type="button"
          role="switch"
          aria-checked={autoAdaptByPurpose}
          disabled={disabled}
          onClick={() => onChange({ autoAdaptByPurpose: !autoAdaptByPurpose })}
          className="mobile-touch inline-flex items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              autoAdaptByPurpose ? 'bg-indigo-600 dark:bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                autoAdaptByPurpose ? 'translate-x-4.5' : 'translate-x-0.5'
              }`}
            />
          </span>
          <span className="text-xs font-semibold text-gray-800 dark:text-gray-100">
            {t('按用途自动适配')}
          </span>
        </button>

        {autoAdaptByPurpose && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{t('场景')}</span>
            <div
              role="radiogroup"
              aria-label={t('场景')}
              className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 dark:border-gray-700 dark:bg-gray-950"
            >
              <button
                type="button"
                role="radio"
                aria-checked={sceneCoverMode === 'empty'}
                disabled={disabled}
                onClick={() => { if (sceneCoverMode !== 'empty') onChange({ sceneCoverMode: 'empty' }); }}
                className={`mobile-touch rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  sceneCoverMode === 'empty'
                    ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
                }`}
              >
                {t('纯空镜')}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={sceneCoverMode === 'with-lead'}
                disabled={disabled}
                onClick={() => { if (sceneCoverMode !== 'with-lead') onChange({ sceneCoverMode: 'with-lead' }); }}
                className={`mobile-touch rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  sceneCoverMode === 'with-lead'
                    ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
                }`}
              >
                {t('带主角入镜')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 默认演员列表 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-gray-800 dark:text-gray-100">{t('默认演员')}</span>
          <button
            type="button"
            disabled={disabled || displayCharacters.length >= limit}
            onClick={handleAddPartner}
            className="mobile-touch inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-indigo-500/70 dark:hover:bg-indigo-950/30 dark:hover:text-indigo-300"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('添加搭档')}</span>
          </button>
        </div>

        <div className="space-y-2.5">
          {displayCharacters.map((actor, index) => {
            const slotLabel = slotLabelOf(index);
            const text = readActorText(actor);
            const hasNegative = Boolean(text.negativePrompt.trim());
            const negativeOpen = openNegativeIds[actor.id] ?? hasNegative;
            const isSingle = displayCharacters.length <= 1;
            const hasSlotContent = Boolean(text.prompt.trim() || hasNegative || actor.name?.trim() || (isSingle && hasLegacyText));

            return (
              <div
                key={actor.id}
                className="rounded-xl border border-gray-200 bg-white p-2.5 dark:border-gray-700/90 dark:bg-gray-900/70"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                        index === 0
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200'
                      }`}
                    >
                      {slotLabel}
                    </span>
                    {actor.name?.trim() && (
                      <span className="min-w-0 max-w-40 truncate text-xs text-gray-500 dark:text-gray-400">
                        {actor.name.trim()}
                      </span>
                    )}
                  </div>

                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => setPickerSlotIndex(index)}
                      className="mobile-touch inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-gray-700 dark:bg-gray-800/80 dark:text-gray-200 dark:hover:border-indigo-500/70 dark:hover:bg-indigo-950/30 dark:hover:text-indigo-300"
                    >
                      <UserRoundSearch className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('载入角色')}</span>
                    </button>

                    <button
                      type="button"
                      aria-expanded={negativeOpen}
                      disabled={disabled}
                      onClick={() => setOpenNegativeIds(prev => ({ ...prev, [actor.id]: !negativeOpen }))}
                      className={`mobile-touch inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                        negativeOpen || hasNegative
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200'
                      }`}
                    >
                      {negativeOpen
                        ? <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        : <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                      <span>{t('负面词')}</span>
                    </button>

                    <button
                      type="button"
                      aria-label={isSingle ? `${t('清空')}${slotLabel}` : `${t('删除')}${slotLabel}`}
                      title={isSingle ? t('清空') : t('删除')}
                      disabled={disabled || (isSingle && !hasSlotContent)}
                      onClick={() => handleRemoveOrClear(index)}
                      className="mobile-touch inline-flex items-center justify-center rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35 dark:text-gray-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <TagAutocompleteTextarea
                  aria-label={slotLabel}
                  showTranslations={false}
                  libraryField={{ textOnly: true }}
                  promptLibraryActions={false}
                  disabled={disabled}
                  value={text.prompt}
                  placeholder={
                    index === 0
                      ? t('留空使用内置默认模特，或点右上角载入角色…')
                      : t('输入搭档外貌提示词…')
                  }
                  className="mobile-touch min-h-16 w-full min-w-0 rounded-lg border border-gray-200 bg-gray-50/70 px-2.5 py-2 font-mono text-xs text-gray-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
                  onValueChange={nextPrompt => handlePromptChange(index, nextPrompt)}
                />

                {negativeOpen && (
                  <div className="mt-2">
                    <TagAutocompleteTextarea
                      aria-label={`${slotLabel}${t('负面词')}`}
                      showTranslations={false}
                      libraryField={{ textOnly: true, negative: true }}
                      promptLibraryActions={false}
                      disabled={disabled}
                      value={text.negativePrompt}
                      placeholder={t('角色负面词（可选）…')}
                      className="mobile-touch min-h-12 w-full min-w-0 rounded-lg border border-gray-200 bg-gray-50/70 px-2.5 py-1.5 font-mono text-xs text-gray-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
                      onValueChange={nextNegative => handleNegativeChange(index, nextNegative)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {pickerSlotIndex !== null && pickerSlotIndex < displayCharacters.length && (
        <CoverActorPickerModal
          slotLabel={slotLabelOf(pickerSlotIndex)}
          onSelect={payload => handlePickActor(pickerSlotIndex, payload)}
          onClose={() => setPickerSlotIndex(null)}
        />
      )}
    </div>
  );
};

export default PromptLibraryCoverActorsEditor;

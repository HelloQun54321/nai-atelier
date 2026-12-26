import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownUp, BookOpen, ImageOff, ImagePlus, Link2, Plus, Search, SlidersHorizontal, Trash2, Unlink2, X } from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { createUuid } from '../../services/id';
import { readActiveNaiKey } from '../../services/naiKeyStorage';
import type { CharacterReferenceSelection, NAIParams, PromptChain } from '../../types';
import { getPaperPresetLayoutDefaults } from '../../services/comic/comicBookshelf';
import { COMIC_PAPER_PRESETS } from '../../services/comic/comicGeometry';
import type {
  ComicBookCastMember,
  ComicBookSpec,
  ComicPaperPreset,
  ComicDialogueMode,
  ComicReadingDirection,
} from '../../services/comic/comicTypes';
import { CloseButton, SegmentedControl, ToolbarButton } from '../DesignSystem';
import { ImagePreviewPortal } from '../ImagePreviewPortal';
import { ReferenceWorkspace } from '../reference/ReferenceWorkspace';
import { SETTINGS_INPUT_CLASS, SettingsDisclosure } from '../SettingsUI';
import { isTopmostModal, useModalA11y } from '../useModalA11y';
import {
  COMIC_CONTROL_PROPS,
  COMIC_FIELD_LABEL_CLASS,
  COMIC_SWATCH_SURFACE_CLASS,
  ComicMiniIconButton,
} from './ComicInspectorShared';

const COMIC_SLIM_RANGE_CLASS = 'w-full min-w-0 cursor-pointer accent-indigo-600 [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-gray-200 dark:[&::-webkit-slider-runnable-track]:bg-gray-700 [&::-webkit-slider-thumb]:mt-[-4px] [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-indigo-600 [&::-webkit-slider-thumb]:shadow-sm';

const COMIC_LINK_BUTTON_CLASS = (linked: boolean) => `inline-flex h-5 w-5 flex-none items-center justify-center rounded-md border transition-colors ${
  linked
    ? 'border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300'
    : 'border-gray-200 bg-white text-gray-400 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-gray-600 dark:hover:text-gray-200'
}`;

const CAST_MEMBER_LIMIT = 24;
const CAST_MEMBER_INPUT_CLASS = 'mobile-touch h-9 min-w-0 w-full rounded-lg border border-gray-200 bg-white px-2 text-xs text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[var(--nai-accent)] focus:ring-1 focus:ring-[color-mix(in_srgb,var(--nai-accent)_35%,transparent)] dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100';
const CAST_HEADER_BUTTON_CLASS = 'inline-flex h-7 items-center gap-1 rounded-lg border border-gray-200/80 bg-white px-2 text-micro font-semibold text-gray-600 transition-colors hover:border-gray-300 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-gray-800';

const buildCastReferenceParams = (
  spec: ComicBookSpec,
  reference?: CharacterReferenceSelection,
): NAIParams => ({
  model: 'nai-diffusion-5-full',
  width: Math.max(64, Math.round(spec.width) || 1024),
  height: Math.max(64, Math.round(spec.height) || 1024),
  steps: 23,
  scale: 5,
  sampler: 'k_euler_ancestral',
  ...(reference ? { characterReferences: { enabled: true, slots: [{ ...reference }] } } : {}),
});

const CastReferenceThumb: React.FC<{ assetId: string }> = ({ assetId }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [assetId]);
  if (failed) return <ImageOff className="h-4 w-4 text-gray-400" aria-hidden="true" />;
  return (
    <img
      src={`/api/character-references/${encodeURIComponent(assetId)}/thumbnail`}
      alt=""
      className="h-full w-full object-cover"
      onError={() => setFailed(true)}
    />
  );
};

const noopCastReferenceMarkChange = () => {};
const noopCastReferenceNotify = () => {};

export interface ComicBookSpecModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialTitle: string;
  initialSpec: ComicBookSpec;
  chains?: PromptChain[];
  characterChains?: PromptChain[];
  onClose: () => void;
  onConfirm: (payload: {
    title: string;
    spec: ComicBookSpec;
    reorderNow?: boolean;
  }) => void;
}

export const ComicBookSpecModal: React.FC<ComicBookSpecModalProps> = ({
  open,
  mode,
  initialTitle,
  initialSpec,
  chains,
  characterChains,
  onClose,
  onConfirm,
}) => {
  useLanguage();
  const dialogRef = useModalA11y<HTMLDivElement>(open, {
    initialFocus: mode === 'create' ? 'first' : 'container',
  });
  const [title, setTitle] = useState(initialTitle);
  const [spec, setSpec] = useState<ComicBookSpec>(initialSpec);
  const [detailsOpen, setDetailsOpen] = useState(mode === 'edit');
  const [reorderNow, setReorderNow] = useState(false);
  const [characterPickerOpen, setCharacterPickerOpen] = useState(false);
  const [characterQuery, setCharacterQuery] = useState('');
  const [referencePickerMemberId, setReferencePickerMemberId] = useState<string | null>(null);
  const [referencePickerParams, setReferencePickerParams] = useState<NAIParams | null>(null);
  const prevOpenRef = useRef(false);

  // 每次由关到开时同步外部传入的标题与规格，并重置手动标记
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;
    setTitle(initialTitle);
    setSpec({ ...initialSpec });
    setDetailsOpen(mode === 'edit');
    setReorderNow(false);
    setCharacterPickerOpen(false);
    setCharacterQuery('');
    setReferencePickerMemberId(null);
    setReferencePickerParams(null);
  }, [open, initialTitle, initialSpec, mode]);

  // Esc 关闭（嵌套画风弹窗打开时由其自身处理）
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (referencePickerMemberId) {
        event.preventDefault();
        setReferencePickerMemberId(null);
        setReferencePickerParams(null);
        return;
      }
      if (!isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, dialogRef, onClose, referencePickerMemberId]);

  const availableCharacterChains = useMemo(
    () => (characterChains ?? (chains ?? []).filter(chain => {
      const raw = chain as PromptChain & { category?: unknown; kind?: unknown };
      return chain.type === 'character' || raw.category === 'character' || raw.kind === 'character';
    })),
    [characterChains, chains],
  );

  const filteredCharacterChains = useMemo(() => {
    const q = characterQuery.trim().toLowerCase();
    if (!q) return availableCharacterChains.slice(0, 60);
    return availableCharacterChains.filter(chain => (
      chain.name.toLowerCase().includes(q)
      || chain.basePrompt?.toLowerCase().includes(q)
      || chain.description?.toLowerCase().includes(q)
      || chain.variableValues?.subject?.toLowerCase().includes(q)
      || chain.tags?.some(tag => tag.toLowerCase().includes(q))
    )).slice(0, 60);
  }, [availableCharacterChains, characterQuery]);

  if (!open || typeof document === 'undefined') return null;

  const updateSpec = (patch: Partial<ComicBookSpec> | ((prev: ComicBookSpec) => ComicBookSpec)) => {
    setSpec(cur => (typeof patch === 'function' ? patch(cur) : { ...cur, ...patch }));
  };

  const castMembers = spec.castMembers ?? [];
  const reachedCastLimit = castMembers.length >= CAST_MEMBER_LIMIT;

  const updateCastMembers = (updater: (members: ComicBookCastMember[]) => ComicBookCastMember[]) => {
    updateSpec(prev => ({ ...prev, castMembers: updater(prev.castMembers ?? []) }));
  };

  const addBlankCastMember = () => {
    if (reachedCastLimit) return;
    updateCastMembers(prev => [...prev, { id: createUuid(), label: '', prompt: '' }]);
  };

  const addCastMemberFromChain = (chain: PromptChain) => {
    if (reachedCastLimit) return;
    const reference = chain.params?.characterReferences?.slots?.[0];
    updateCastMembers(prev => [
      ...prev,
      {
        id: createUuid(),
        characterChainId: chain.id,
        label: chain.name,
        prompt: [chain.basePrompt, chain.variableValues?.subject].filter(Boolean).join(', '),
        negativePrompt: chain.negativePrompt || '',
        ...(reference ? { reference: { ...reference } } : {}),
      },
    ]);
    setCharacterPickerOpen(false);
    setCharacterQuery('');
  };

  const updateCastMember = (memberId: string, patch: Partial<ComicBookCastMember>) => {
    updateCastMembers(prev => prev.map(member => (member.id === memberId ? { ...member, ...patch } : member)));
  };

  const applyCastMemberReference = (memberId: string, reference?: CharacterReferenceSelection) => {
    updateCastMembers(prev => prev.map(member => {
      if (member.id !== memberId) return member;
      return {
        id: member.id,
        label: member.label,
        prompt: member.prompt,
        ...(member.characterChainId ? { characterChainId: member.characterChainId } : {}),
        ...(member.negativePrompt ? { negativePrompt: member.negativePrompt } : {}),
        ...(reference ? { reference: { ...reference } } : {}),
      };
    }));
  };

  const removeCastMember = (memberId: string) => {
    updateCastMembers(prev => prev.filter(member => member.id !== memberId));
    if (referencePickerMemberId === memberId) {
      setReferencePickerMemberId(null);
      setReferencePickerParams(null);
    }
  };

  const openCastReferencePicker = (member: ComicBookCastMember) => {
    setReferencePickerMemberId(member.id);
    setReferencePickerParams(buildCastReferenceParams(spec, member.reference));
  };

  const closeCastReferencePicker = () => {
    setReferencePickerMemberId(null);
    setReferencePickerParams(null);
  };

  const handleCastReferenceParams = (next: NAIParams) => {
    setReferencePickerParams(next);
    if (!referencePickerMemberId) return;
    applyCastMemberReference(referencePickerMemberId, next.characterReferences?.slots?.[0]);
  };

  const submit = () => {
    const cleanTitle = title.trim();
    if (mode === 'create' && !cleanTitle) return;
    onConfirm({
      title: cleanTitle,
      spec: { ...spec },
      reorderNow: mode === 'edit' ? reorderNow : undefined,
    });
  };

  // 页边距在规格中为归一化值（0.04 = 4%），滑杆用百分比
  const marginXPct = Math.round(spec.marginX * 1000) / 10;
  const marginYPct = Math.round(spec.marginY * 1000) / 10;

  const handleMarginXChange = (pct: number) => {
    const nextX = Math.round(Math.max(0, Math.min(12, pct)) * 100) / 10000;
    updateSpec(spec.marginLinked ? { marginX: nextX, marginY: nextX } : { marginX: nextX });
  };

  const handleMarginYChange = (pct: number) => {
    const nextY = Math.round(Math.max(0, Math.min(12, pct)) * 100) / 10000;
    updateSpec({ marginY: nextY });
  };

  const toggleMarginLinked = () => {
    const nextLinked = !spec.marginLinked;
    updateSpec(nextLinked ? { marginLinked: true, marginY: spec.marginX } : { marginLinked: false });
  };

  const handleGutterXChange = (px: number) => {
    const nextX = Math.max(0, Math.min(40, Math.round(px)));
    updateSpec(spec.gutterLinked ? { gutterX: nextX, gutterY: nextX } : { gutterX: nextX });
  };

  const handleGutterYChange = (px: number) => {
    const nextY = Math.max(0, Math.min(40, Math.round(px)));
    updateSpec({ gutterY: nextY });
  };

  const toggleGutterLinked = () => {
    const nextLinked = !spec.gutterLinked;
    updateSpec(nextLinked ? { gutterLinked: true, gutterY: spec.gutterX } : { gutterLinked: false });
  };

  const handleReadingDirectionChange = (dir: ComicReadingDirection) => {
    updateSpec({ readingDirection: dir });
    if (mode === 'edit' && dir !== initialSpec.readingDirection) {
      setReorderNow(true);
    }
  };

  const selectPreset = (preset: ComicPaperPreset) => {
    const patch: Partial<ComicBookSpec> = {
      paperPresetId: preset.id,
      width: preset.width,
      height: preset.height,
    };
    if (mode === 'create') {
      const layout = getPaperPresetLayoutDefaults(preset.id);
      patch.readingDirection = layout.readingDirection;
      patch.defaultBubbleWritingMode = layout.defaultBubbleWritingMode;
      patch.marginX = layout.marginX;
      patch.marginY = layout.marginY;
      patch.marginLinked = layout.marginLinked;
      patch.gutterX = layout.gutterX;
      patch.gutterY = layout.gutterY;
      patch.gutterLinked = layout.gutterLinked;
      patch.borderWidth = layout.borderWidth;
      patch.borderColor = layout.borderColor;
    }
    updateSpec(patch);
  };

  const handleCustomDimension = (value: string, field: 'width' | 'height') => {
    const next = Number(value);
    if (!Number.isFinite(next) || next <= 0) return;
    updateSpec({ [field]: next, paperPresetId: 'custom' } as Partial<ComicBookSpec>);
  };

  const marginSummary = t('边距 {0}%', [marginXPct]);
  const gutterSummary = spec.gutterLinked
    ? t('格距 {0}px', [spec.gutterX])
    : t('格距 {0}×{1}px', [spec.gutterX, spec.gutterY]);
  const layoutSummary = `${spec.readingDirection === 'rtl' ? t('右→左') : t('左→右')} · ${spec.defaultBubbleWritingMode === 'vertical' ? t('竖排') : t('横排')} · ${marginSummary} · ${gutterSummary}`;
  // 展开态只保留标题，折叠态才展示摘要，避免标题行重复信息
  const detailsSummary = detailsOpen
    ? t('原稿版式细节')
    : `${t('原稿版式细节')} · ${layoutSummary}`;

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    const tag = (event.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    event.preventDefault();
    submit();
  };

  return (
    <ImagePreviewPortal>
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create' ? t('新建漫画作品') : t('作品规格设置')}
      className="fixed inset-0 z-[1650] flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="operation-dialog appearance-panel flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900"
        onClick={e => e.stopPropagation()}
      >
        {/* 弹窗顶栏 */}
        <div className="flex flex-none items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <div className="flex items-center gap-2.5">
            {mode === 'create' ? (
              <BookOpen className="h-4.5 w-4.5 text-indigo-500" aria-hidden="true" />
            ) : (
              <SlidersHorizontal className="h-4.5 w-4.5 text-indigo-500" aria-hidden="true" />
            )}
            <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              {mode === 'create' ? t('新建漫画作品') : t('作品规格设置')}
            </h2>
          </div>
          <CloseButton size="sm" label="关闭" onClick={onClose} />
        </div>

        {/* 主体（可滚动） */}
        <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-4 py-3 text-xs">
          <label className="block space-y-1">
            <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('作品名称')}</span>
            <input
              type="text"
              autoFocus={mode === 'create'}
              aria-label={t('作品名称')}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={t('例如：第 1 话 雨中重逢')}
              className={SETTINGS_INPUT_CLASS}
            />
          </label>

          <div className="space-y-1.5">
            <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('纸张画幅')}</span>
            <div className="grid grid-cols-2 gap-2">
              {COMIC_PAPER_PRESETS.map(preset => {
                const selected = spec.paperPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectPreset(preset)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${selected ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-gray-600'}`}
                  >
                    <span className="block text-xs font-semibold">{preset.label}</span>
                    <span className="mt-0.5 block font-mono text-micro tabular-nums text-gray-400">
                      {preset.width}×{preset.height}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                aria-label={t('自定义画幅宽度')}
                value={spec.width}
                onChange={e => handleCustomDimension(e.target.value, 'width')}
                className={`${SETTINGS_INPUT_CLASS} min-w-0 font-mono tabular-nums`}
              />
              <span className="flex-none text-gray-400" aria-hidden="true">×</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                aria-label={t('自定义画幅高度')}
                value={spec.height}
                onChange={e => handleCustomDimension(e.target.value, 'height')}
                className={`${SETTINGS_INPUT_CLASS} min-w-0 font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="space-y-1">
            <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('气泡方式')}</span>
            <SegmentedControl<ComicDialogueMode>
              mode="buttons"
              size="sm"
              ariaLabel={t('气泡方式')}
              value={spec.dialogueMode === 'ai-bubble' ? 'ai-bubble' : 'clean-vector'}
              onChange={value => updateSpec({ dialogueMode: value })}
              className="w-full [&>button]:min-w-0 [&>button]:flex-1"
              options={[
                { value: 'clean-vector', label: t('后期加气泡') },
                { value: 'ai-bubble', label: t('AI 出气泡') },
              ]}
            />
          </div>

          <div className="space-y-1.5" data-comic-cast-members>
            <div className="flex min-w-0 items-center gap-1.5">
              <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('出场角色')}</span>
              <div className="ml-auto flex flex-none items-center gap-1">
                {availableCharacterChains.length > 0 && (
                  <button
                    type="button"
                    {...COMIC_CONTROL_PROPS}
                    data-control-size="compact"
                    aria-expanded={characterPickerOpen}
                    disabled={reachedCastLimit}
                    title={reachedCastLimit ? t('最多 24 位出场角色') : undefined}
                    onClick={() => setCharacterPickerOpen(open => !open)}
                    className={CAST_HEADER_BUTTON_CLASS}
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>{t('角色库')}</span>
                  </button>
                )}
                <button
                  type="button"
                  {...COMIC_CONTROL_PROPS}
                  data-control-size="compact"
                  disabled={reachedCastLimit}
                  title={reachedCastLimit ? t('最多 24 位出场角色') : undefined}
                  onClick={addBlankCastMember}
                  className={CAST_HEADER_BUTTON_CLASS}
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>{t('添加')}</span>
                </button>
              </div>
            </div>

            {characterPickerOpen && availableCharacterChains.length > 0 && (
              <div className="appearance-group space-y-1 rounded-xl border border-gray-200/80 bg-white p-1.5 dark:border-gray-700/80 dark:bg-gray-900/80">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                  <input
                    type="text"
                    {...COMIC_CONTROL_PROPS}
                    data-control-size="compact"
                    aria-label={t('搜索角色库')}
                    value={characterQuery}
                    onChange={e => setCharacterQuery(e.target.value)}
                    placeholder={t('搜索角色库…')}
                    className="mobile-touch h-8 w-full min-w-0 rounded-lg border border-gray-200 bg-gray-50 py-1 pl-6 pr-2 text-xs text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[var(--nai-accent)] focus:bg-white dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100"
                  />
                </div>
                <div className="max-h-40 space-y-0.5 overflow-y-auto">
                  {filteredCharacterChains.length > 0 ? filteredCharacterChains.map(chain => (
                    <button
                      key={chain.id}
                      type="button"
                      {...COMIC_CONTROL_PROPS}
                      data-control-size="compact"
                      aria-label={t('添加角色：{0}', [chain.name])}
                      onClick={() => addCastMemberFromChain(chain)}
                      className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-xs hover:bg-[color-mix(in_srgb,var(--nai-accent)_10%,transparent)]"
                    >
                      <span className="min-w-0 flex-1 truncate font-medium text-gray-800 dark:text-gray-100">{chain.name}</span>
                      {chain.basePrompt.trim() && (
                        <span className="hidden min-w-0 max-w-[45%] truncate text-micro text-gray-400 sm:block">{chain.basePrompt}</span>
                      )}
                      <span className="flex-none text-micro font-semibold text-[var(--nai-accent)]">+ {t('添加')}</span>
                    </button>
                  )) : (
                    <div className="px-1.5 py-1 text-micro text-gray-400">{t('无匹配角色')}</div>
                  )}
                </div>
              </div>
            )}

            {castMembers.length > 0 && (
              <div className="space-y-1.5">
                {castMembers.map((member, index) => {
                  const memberDisplayName = member.label.trim() || t('角色 {0}', [index + 1]);
                  return (
                    <div key={member.id} className="flex min-w-0 items-center gap-1.5">
                      <div className="relative h-9 w-9 flex-none">
                        <button
                          type="button"
                          {...COMIC_CONTROL_PROPS}
                          data-control-size="compact"
                          aria-label={t('选择角色参考图：{0}', [memberDisplayName])}
                          title={member.reference ? t('更换角色参考图') : t('绑定角色参考图')}
                          onClick={() => openCastReferencePicker(member)}
                          className={`flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg transition-colors ${
                            member.reference
                              ? 'border border-gray-200 bg-gray-100 hover:border-[var(--nai-accent)] dark:border-gray-700 dark:bg-gray-900'
                              : 'border border-dashed border-gray-300 text-gray-400 hover:border-[var(--nai-accent)] hover:text-[var(--nai-accent)] dark:border-gray-600'
                          }`}
                        >
                          {member.reference ? (
                            <CastReferenceThumb assetId={member.reference.assetId} />
                          ) : (
                            <ImagePlus className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                        {member.reference && (
                          <button
                            type="button"
                            aria-label={t('清除参考图：{0}', [memberDisplayName])}
                            title={t('清除参考图')}
                            onClick={() => applyCastMemberReference(member.id)}
                            className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 shadow-sm transition-colors hover:border-red-300 hover:text-red-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                          >
                            <X className="h-2.5 w-2.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div className="grid min-w-0 flex-1 grid-cols-2 gap-1">
                        <input
                          type="text"
                          {...COMIC_CONTROL_PROPS}
                          data-control-size="compact"
                          aria-label={t('角色名')}
                          placeholder={t('角色名')}
                          value={member.label}
                          onChange={e => updateCastMember(member.id, { label: e.target.value })}
                          className={CAST_MEMBER_INPUT_CLASS}
                        />
                        <input
                          type="text"
                          {...COMIC_CONTROL_PROPS}
                          data-control-size="compact"
                          aria-label={t('外貌/服装英文词')}
                          placeholder={t('外貌/服装英文词')}
                          value={member.prompt}
                          onChange={e => updateCastMember(member.id, { prompt: e.target.value })}
                          className={CAST_MEMBER_INPUT_CLASS}
                        />
                      </div>
                      <ComicMiniIconButton
                        label={t('删除出场角色：{0}', [memberDisplayName])}
                        danger
                        onClick={() => removeCastMember(member.id)}
                      >
                        <Trash2 />
                      </ComicMiniIconButton>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {mode === 'edit' && (
          <SettingsDisclosure
            summary={detailsSummary}
            open={detailsOpen}
            onToggle={setDetailsOpen}
            className="border-t border-gray-200/80 pt-2 dark:border-gray-800"
            summaryClassName="text-xs"
          >
            <div className="mt-3 space-y-3.5">
              {/* 页边距与格间距（2 列并排紧凑布局） */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-baseline gap-1">
                      <span className="font-semibold text-gray-700 dark:text-gray-200">{t('页边距')}</span>
                      {spec.marginLinked && (
                        <span className="font-mono text-micro tabular-nums text-gray-400">{marginXPct}%</span>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={spec.marginLinked ? t('拆分左右与上下页边距') : t('联动页边距')}
                      title={spec.marginLinked ? t('拆分左右与上下页边距') : t('联动页边距')}
                      aria-pressed={spec.marginLinked}
                      onClick={toggleMarginLinked}
                      className={COMIC_LINK_BUTTON_CLASS(spec.marginLinked)}
                    >
                      {spec.marginLinked ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
                    </button>
                  </div>
                  {spec.marginLinked ? (
                    <input
                      type="range"
                      aria-label={t('页边距')}
                      min={0}
                      max={12}
                      step={0.5}
                      value={marginXPct}
                      onChange={e => handleMarginXChange(Number(e.target.value))}
                      className={COMIC_SLIM_RANGE_CLASS}
                    />
                  ) : (
                    <div className="space-y-1">
                      <label className="flex items-center gap-1.5">
                        <span className="w-6 flex-none text-micro text-gray-500 dark:text-gray-400">{t('左右')}</span>
                        <input
                          type="range"
                          aria-label={t('左右页边距')}
                          min={0}
                          max={12}
                          step={0.5}
                          value={marginXPct}
                          onChange={e => handleMarginXChange(Number(e.target.value))}
                          className={COMIC_SLIM_RANGE_CLASS}
                        />
                        <span className="w-10 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{marginXPct}%</span>
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span className="w-6 flex-none text-micro text-gray-500 dark:text-gray-400">{t('上下')}</span>
                        <input
                          type="range"
                          aria-label={t('上下页边距')}
                          min={0}
                          max={12}
                          step={0.5}
                          value={marginYPct}
                          onChange={e => handleMarginYChange(Number(e.target.value))}
                          className={COMIC_SLIM_RANGE_CLASS}
                        />
                        <span className="w-10 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{marginYPct}%</span>
                      </label>
                    </div>
                  )}
                </div>

                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-baseline gap-1">
                      <span className="font-semibold text-gray-700 dark:text-gray-200">{t('格间距')}</span>
                      {spec.gutterLinked && (
                        <span className="font-mono text-micro tabular-nums text-gray-400">{spec.gutterX}px</span>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={spec.gutterLinked ? t('拆分横竖格间距') : t('联动横竖格间距')}
                      title={spec.gutterLinked ? t('拆分横竖格间距') : t('联动横竖格间距')}
                      aria-pressed={spec.gutterLinked}
                      onClick={toggleGutterLinked}
                      className={COMIC_LINK_BUTTON_CLASS(spec.gutterLinked)}
                    >
                      {spec.gutterLinked ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
                    </button>
                  </div>
                  {spec.gutterLinked ? (
                    <input
                      type="range"
                      aria-label={t('格间距')}
                      min={0}
                      max={40}
                      step={2}
                      value={spec.gutterX}
                      onChange={e => handleGutterXChange(Number(e.target.value))}
                      className={COMIC_SLIM_RANGE_CLASS}
                    />
                  ) : (
                    <div className="space-y-1">
                      <label className="flex items-center gap-1.5">
                        <span className="w-6 flex-none text-micro text-gray-500 dark:text-gray-400">{t('横')}</span>
                        <input
                          type="range"
                          aria-label={t('横向格间距')}
                          min={0}
                          max={40}
                          step={2}
                          value={spec.gutterY}
                          onChange={e => handleGutterYChange(Number(e.target.value))}
                          className={COMIC_SLIM_RANGE_CLASS}
                        />
                        <span className="w-10 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{spec.gutterY}px</span>
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span className="w-6 flex-none text-micro text-gray-500 dark:text-gray-400">{t('竖')}</span>
                        <input
                          type="range"
                          aria-label={t('纵向格间距')}
                          min={0}
                          max={40}
                          step={2}
                          value={spec.gutterX}
                          onChange={e => handleGutterXChange(Number(e.target.value))}
                          className={COMIC_SLIM_RANGE_CLASS}
                        />
                        <span className="w-10 flex-none text-right font-mono text-micro tabular-nums text-gray-400">{spec.gutterX}px</span>
                      </label>
                    </div>
                  )}
                </div>
              </div>

              {/* 阅读方向 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-gray-700 dark:text-gray-200">{t('阅读方向')}</span>
                  {mode === 'edit' && (
                    <button
                      type="button"
                      aria-pressed={reorderNow}
                      onClick={() => setReorderNow(cur => !cur)}
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-micro font-medium transition-colors ${reorderNow ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/10 dark:hover:text-gray-200'}`}
                    >
                      <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                      <span>{t('重排格号')}</span>
                    </button>
                  )}
                </div>
                <SegmentedControl<ComicReadingDirection>
                  mode="buttons"
                  size="sm"
                  ariaLabel={t('阅读方向')}
                  value={spec.readingDirection}
                  onChange={handleReadingDirectionChange}
                  className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                  options={[
                    { value: 'rtl', label: t('右 → 左（日漫）') },
                    { value: 'ltr', label: t('左 → 右（条漫）') },
                  ]}
                />
              </div>

              {/* 默认框线 */}
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-micro font-medium text-gray-600 dark:text-gray-300">
                  <span>{t('默认框线')}</span>
                  <span className="font-mono tabular-nums text-gray-400">{spec.borderWidth}px</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="range"
                    aria-label={t('默认框线粗细')}
                    min={0}
                    max={6}
                    step={0.5}
                    value={spec.borderWidth}
                    onChange={e => updateSpec({ borderWidth: Number(e.target.value) })}
                    className="min-w-0 flex-1 accent-indigo-600"
                  />
                  <input
                    type="color"
                    data-swatch="true"
                    aria-label={t('默认框线颜色')}
                    value={spec.borderColor}
                    onChange={e => updateSpec({ borderColor: e.target.value })}
                    className={`h-6 w-6 flex-none cursor-pointer rounded-md bg-transparent p-0.5 ${COMIC_SWATCH_SURFACE_CLASS}`}
                  />
                </div>
              </label>

              {/* 默认气泡文字 */}
              <div className="space-y-1">
                <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('默认气泡文字')}</span>
                <SegmentedControl<'vertical' | 'horizontal'>
                  mode="buttons"
                  size="sm"
                  ariaLabel={t('默认气泡文字')}
                  value={spec.defaultBubbleWritingMode}
                  onChange={value => updateSpec({ defaultBubbleWritingMode: value })}
                  className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                  options={[
                    { value: 'vertical', label: t('竖排') },
                    { value: 'horizontal', label: t('横排') },
                  ]}
                />
              </div>

            </div>
          </SettingsDisclosure>
          )}
        </div>

        {/* 弹窗底栏 */}
        <div className="flex flex-none items-center justify-end gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-800">
          <ToolbarButton onClick={onClose} className="text-xs">
            {t('取消')}
          </ToolbarButton>
          <ToolbarButton
            tone="primary"
            disabled={mode === 'create' && !title.trim()}
            onClick={submit}
            className="text-xs"
          >
            {mode === 'create' ? t('创建作品') : t('保存规格')}
          </ToolbarButton>
        </div>
      </div>
    </div>
    {referencePickerMemberId && referencePickerParams && createPortal(
      <div
        className="ui-backdrop-enter fixed inset-0 z-[2500] flex items-center justify-center bg-black/55 p-2 backdrop-blur-sm sm:p-4"
        onMouseDown={event => { if (event.target === event.currentTarget) closeCastReferencePicker(); }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('参考选择')}
          className="appearance-panel flex max-h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
        >
          <div className="flex flex-none items-center justify-between gap-3 border-b border-gray-200/80 px-4 py-2.5 dark:border-gray-800">
            <span className="text-sm font-bold text-gray-900 dark:text-gray-100">{t('参考选择')}</span>
            <CloseButton size="sm" label="关闭" onClick={closeCastReferencePicker} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
            <ReferenceWorkspace
              params={referencePickerParams}
              setParams={handleCastReferenceParams}
              markChange={noopCastReferenceMarkChange}
              apiKey={readActiveNaiKey()}
              notify={noopCastReferenceNotify}
              visible
              initialTab="precise"
            />
          </div>
        </div>
      </div>,
      document.body,
    )}
    </ImagePreviewPortal>
  );
};

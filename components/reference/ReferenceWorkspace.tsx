import React, { useEffect, useState } from 'react';
import { Lock, LockOpen, ScanSearch, Sparkles } from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { getRuntimeNaiModelInfo } from '../../services/naiModels';
import { useNaiRuntime } from '../../services/naiRuntime';
import type { ImageEditOperation, NAIParams } from '../../types';
import { CharacterReferenceManager } from '../CharacterReferenceManager';
import { VibeManager } from '../VibeManager';

interface ReferenceWorkspaceProps {
  params: NAIParams;
  setParams: (params: NAIParams) => void;
  markChange: () => void;
  apiKey: string;
  notify: (message: string, type?: 'success' | 'error') => void;
  operation?: ImageEditOperation;
  /** 是否当前位于「参考」标签页。隐藏时依然保活 Vibe 后台导入与切模型复用副作用。 */
  visible: boolean;
  locked?: boolean;
  onToggleLock?: () => void;
  /** 打开时优先定位的参考类型；当前模型不支持时自动回退。 */
  initialTab?: ReferenceTab;
}

type ReferenceTab = 'precise' | 'vibe';

/**
 * 实验室左半屏一体化「参考」工作台：
 * 将精准参考与氛围参考切换、搜索与入库合并进同一顶行，全程不遮挡右半屏成图。
 */
export const ReferenceWorkspace: React.FC<ReferenceWorkspaceProps> = ({
  params, setParams, markChange, apiKey, notify,   operation, visible, locked = false, onToggleLock, initialTab,
}) => {
  useLanguage();
  const runtime = useNaiRuntime();
  const modelInfo = getRuntimeNaiModelInfo(params.model, runtime);

  const supportsPrecise = operation === 'inpaint' || operation === 'outpaint'
    ? modelInfo.supportsCharacterReferenceInpainting
    : modelInfo.supportsCharacterReferences;
  const supportsVibe = (!operation || operation === 'image-to-image') && modelInfo.supportsVibes;

  const preciseSlots = params.characterReferences?.slots.length ?? 0;
  const preciseActive = Boolean(params.characterReferences?.enabled && preciseSlots > 0);
  const vibeSlots = params.vibes?.slots.length ?? 0;
  const vibeActive = Boolean(params.vibes?.enabled && vibeSlots > 0);

  const [tab, setTab] = useState<ReferenceTab>(() => {
    if (initialTab === 'vibe' && supportsVibe) return 'vibe';
    if (initialTab === 'precise' && supportsPrecise) return 'precise';
    if (!supportsPrecise && supportsVibe) return 'vibe';
    if (supportsVibe && vibeActive && !preciseActive) return 'vibe';
    return 'precise';
  });

  useEffect(() => {
    if (tab === 'vibe' && !supportsVibe && supportsPrecise) setTab('precise');
    else if (tab === 'precise' && !supportsPrecise && supportsVibe) setTab('vibe');
  }, [tab, supportsPrecise, supportsVibe]);

  if (!supportsPrecise && !supportsVibe) return null;

  const currentTab: ReferenceTab = tab === 'vibe' && supportsVibe ? 'vibe' : supportsPrecise ? 'precise' : 'vibe';

  const headerLeft = supportsPrecise && supportsVibe ? (
    <div
      role="tablist"
      aria-label={t('参考类型')}
      className="ref-studio-tabs appearance-group shrink-0 border border-gray-200/90 bg-gray-100/80 dark:border-gray-800 dark:bg-gray-900/80"
    >
      <button
        type="button"
        role="tab"
        aria-selected={currentTab === 'precise'}
        onClick={() => setTab('precise')}
        className={`ref-studio-tab ${
          currentTab === 'precise'
            ? 'bg-white text-gray-900 shadow-xs dark:bg-gray-800 dark:text-white'
            : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
        }`}
      >
        <ScanSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t('精准参考')}</span>
        {preciseSlots > 0 && (
          <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-px font-mono text-[11px] font-bold ${
            preciseActive
              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300'
              : 'bg-gray-200/80 text-gray-500 dark:bg-gray-700 dark:text-gray-400'
          }`}>
            {preciseActive && <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" aria-hidden="true" />}
            {preciseSlots}
          </span>
        )}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={currentTab === 'vibe'}
        onClick={() => setTab('vibe')}
        className={`ref-studio-tab ${
          currentTab === 'vibe'
            ? 'bg-white text-gray-900 shadow-xs dark:bg-gray-800 dark:text-white'
            : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
        }`}
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t('氛围参考')}</span>
        {vibeSlots > 0 && (
          <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-px font-mono text-[11px] font-bold ${
            vibeActive
              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300'
              : 'bg-gray-200/80 text-gray-500 dark:bg-gray-700 dark:text-gray-400'
          }`}>
            {vibeActive && <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" aria-hidden="true" />}
            {vibeSlots}
          </span>
        )}
      </button>
    </div>
  ) : (
    <div className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-gray-900 dark:text-white">
      {supportsPrecise ? <ScanSearch className="h-4 w-4 text-indigo-500" aria-hidden="true" /> : <Sparkles className="h-4 w-4 text-indigo-500" aria-hidden="true" />}
      <span>{supportsPrecise ? t('精准参考') : t('氛围参考')}</span>
    </div>
  );

  const headerRight = onToggleLock ? (
    <button
      type="button"
      onClick={onToggleLock}
      aria-pressed={locked}
      aria-label={locked ? t('解锁参考') : t('锁定参考')}
      title={locked ? t('已锁定（导入/重置时保留）') : t('锁定参考')}
      className={`flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl border transition-colors ${
        locked
          ? 'border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-400'
          : 'appearance-group border-gray-200/90 bg-white/85 text-gray-400 hover:border-indigo-300 hover:text-gray-700 dark:border-gray-800 dark:bg-gray-900/75 dark:hover:text-gray-200'
      }`}
    >
      {locked ? <Lock className="h-3.5 w-3.5" aria-hidden="true" /> : <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />}
    </button>
  ) : undefined;

  return (
    <div className={visible ? 'flex min-w-0 flex-col' : 'hidden'}>
      {supportsPrecise && visible && currentTab === 'precise' && (
        <CharacterReferenceManager
          params={params}
          setParams={setParams}
          markChange={markChange}
          notify={notify}
          operation={operation}
          active
          headerLeft={headerLeft}
          headerRight={headerRight}
        />
      )}

      {supportsVibe && (
        <VibeManager
          params={params}
          setParams={setParams}
          markChange={markChange}
          apiKey={apiKey}
          notify={notify}
          operation={operation}
          active={visible && currentTab === 'vibe'}
          headerLeft={headerLeft}
          headerRight={headerRight}
        />
      )}
    </div>
  );
};

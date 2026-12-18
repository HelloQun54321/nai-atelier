import React from 'react';
import { PromptPurposeGroup } from './PromptPurposeGroup';
import { PROMPT_PURPOSE_GROUPS, PROMPT_PURPOSES, type PromptPurposeId } from '../services/promptPurposes.mjs';
import { t, useLanguage } from '../services/i18n';

export function PromptPurposePicker({ value, onChange, disabled = false, label = '用途 Tag', flat = false, hideLabel = false }: {
  value: readonly PromptPurposeId[];
  onChange: (value: PromptPurposeId[]) => void;
  disabled?: boolean;
  label?: string;
  /** 为 true 时直接按分组小标题平铺所有用途芯片，不再二次折叠。 */
  flat?: boolean;
  /** 外层折叠标题已展示标签时可隐藏重复 legend。 */
  hideLabel?: boolean;
}) {
  useLanguage();
  const renderChip = (id: PromptPurposeId) => {
    const item = PROMPT_PURPOSES.find(entry => entry.id === id)!;
    const active = value.includes(item.id);
    return (
      <button
        key={item.id}
        type="button"
        aria-pressed={active}
        title={t(item.description)}
        disabled={disabled}
        onClick={() => onChange(active ? value.filter(entry => entry !== item.id) : [...value, item.id])}
        className={`mobile-touch rounded-lg border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-50 ${active
          ? 'border-indigo-400 bg-indigo-50 font-medium text-indigo-700 dark:border-indigo-500/70 dark:bg-indigo-950/60 dark:text-indigo-200'
          : 'appearance-group border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300 dark:hover:border-gray-600'}`}
      >
        {t(item.label)}
      </button>
    );
  };
  return <fieldset disabled={disabled} className="min-w-0">
    {!hideLabel && <legend className="mb-2 text-sm font-semibold">{t(label)}</legend>}
    {flat ? (
      <div className="space-y-3">
        {PROMPT_PURPOSE_GROUPS.map(group => (
          <section key={group.id} data-prompt-purpose-group={group.id} className="min-w-0">
            <p className="mb-1.5 text-micro font-semibold text-gray-500 dark:text-gray-400">{t(group.label)}</p>
            <div className="flex flex-wrap gap-1.5">{group.purposes.map(renderChip)}</div>
          </section>
        ))}
      </div>
    ) : (
      <div className="space-y-2">{PROMPT_PURPOSE_GROUPS.map(group => <PromptPurposeGroup key={group.id} id={group.id} label={group.label}
        summary={group.purposes.filter(id => value.includes(id)).map(id => t(PROMPT_PURPOSES.find(item => item.id === id)!.label)).join('、')}>
        <div className="flex flex-wrap gap-1.5">{group.purposes.map(renderChip)}</div></PromptPurposeGroup>)}</div>
    )}
  </fieldset>;
}

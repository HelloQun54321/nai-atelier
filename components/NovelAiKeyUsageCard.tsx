import React, { useCallback, useEffect, useState } from 'react';
import { t, useLanguage } from '../services/i18n';
import { getUsageEventStats, type KeyUsageRow } from '../services/usageEvents';
import { KeyUsageSection } from './KeyUsageSection';
import { SETTINGS_SEGMENT_CLASS, SETTINGS_SEGMENT_OFF, SETTINGS_SEGMENT_ON } from './SettingsUI';

type KeyUsageRange = '7' | '30' | 'year' | 'all';

const RANGES: { id: KeyUsageRange; label: string }[] = [
  { id: '7', label: '7天' },
  { id: '30', label: '30天' },
  { id: 'year', label: '今年' },
  { id: 'all', label: '全部' },
];

/** 设置 > NovelAI 内的独立 Key 用量面板，与 Key 池和 Anlas 预算同处一屏。 */
export const NovelAiKeyUsageCard: React.FC = () => {
  useLanguage();
  const [range, setRange] = useState<KeyUsageRange>('30');
  const [rows, setRows] = useState<KeyUsageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);

  const retry = useCallback(() => setReloadToken(value => value + 1), []);

  useEffect(() => {
    const refresh = () => setReloadToken(value => value + 1);
    window.addEventListener('nai-api-key-changed', refresh);
    return () => window.removeEventListener('nai-api-key-changed', refresh);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const currentYear = String(new Date().getFullYear());
    const request = range === 'year'
      ? getUsageEventStats('365', controller.signal, undefined, currentYear)
      : getUsageEventStats(range, controller.signal);

    request
      .then(data => {
        if (!controller.signal.aborted) setRows(data.keys);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRows([]);
          setError(t('Key 用量加载失败'));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [range, reloadToken]);

  const periodLabel = range === '7'
    ? t('近 7 天')
    : range === '30'
      ? t('近 30 天')
      : range === 'year'
        ? String(new Date().getFullYear())
        : t('全部');

  const periodPicker = (
    <div role="group" aria-label={t('Key 用量统计范围')} className={SETTINGS_SEGMENT_CLASS}>
      {RANGES.map(option => {
        const active = range === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => setRange(option.id)}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${active ? SETTINGS_SEGMENT_ON : SETTINGS_SEGMENT_OFF}`}
          >
            {t(option.label)}
          </button>
        );
      })}
    </div>
  );

  return (
    <KeyUsageSection
      rows={rows}
      period={periodLabel}
      periodPicker={periodPicker}
      includeLifetime={range === 'all'}
      headingLevel={4}
      loading={loading}
      error={error}
      onRetry={retry}
    />
  );
};

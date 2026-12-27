import { useEffect, useMemo, useState } from 'react';
import { t } from '../services/i18n';
import { getActiveGenerationKeys, subscribeGenerationSeries } from '../services/generationSeries';
import { useNaiChannelMode } from '../services/naiChannel';
import { useNaiKeyPool } from '../services/naiKeyPool';
import { naiKeyVault, type NaiKeyEntry } from '../services/naiKeyVault';
import { getCachedNovelaiSubscription, usageRemainingPercent } from '../services/naiUsage';

/** 每个工作台独立选用密钥。控件只拿到备注、编号和状态，不传递密钥正文。 */
export function useGenerationKeySelection(apiKey: string) {
    const [vaultKeys, setVaultKeys] = useState<NaiKeyEntry[]>([]);
    const [selectedKeyId, setSelectedKeyId] = useState('');
    const [activeGenerationKeys, setActiveGenerationKeys] = useState<Set<string>>(() => getActiveGenerationKeys());
    const keyPool = useNaiKeyPool({ loadRemote: true });
    useEffect(() => {
        let cancelled = false;
        let revision = 0;
        const loadVault = () => {
            const ticket = ++revision;
            void naiKeyVault.list().then(list => {
                if (cancelled || ticket !== revision) return;
                setVaultKeys(list);
                setSelectedKeyId(current => (current && !list.some(item => item.id === current) ? '' : current));
            }).catch(() => {});
        };
        loadVault();
        window.addEventListener('nai-key-vault-changed', loadVault);
        return () => {
            cancelled = true;
            window.removeEventListener('nai-key-vault-changed', loadVault);
        };
    }, []);
    useEffect(() => {
        const syncKeys = () => {
            const next = getActiveGenerationKeys();
            setActiveGenerationKeys(prev => prev.size === next.size && [...next].every(key => prev.has(key)) ? prev : next);
        };
        syncKeys();
        return subscribeGenerationSeries(syncKeys);
    }, []);
    const selectedKeyEntry = useMemo(
        () => (selectedKeyId ? vaultKeys.find(item => item.id === selectedKeyId) || null : null),
        [selectedKeyId, vaultKeys],
    );
    const effectiveApiKey = selectedKeyEntry?.key.trim() || apiKey;
    const globalPerUseChannel = useNaiChannelMode() === 'per-use';
    // 按次渠道不估算官方点数与额度，也不做费用确认；本页手动选 Key 时以该 Key 的计费方式为准。
    const perUseChannel = selectedKeyEntry ? selectedKeyEntry.billingMode === 'per-use' : globalPerUseChannel;
    const generationKeyOptions = useMemo(() => vaultKeys.map(entry => {
        const trimmed = entry.key.trim();
        const poolMember = keyPool.members.find(member => member.entry.id === entry.id);
        const cached = entry.billingMode !== 'per-use' ? getCachedNovelaiSubscription(trimmed) : null;
        const info = poolMember?.info ?? cached;
        const remainingPercent = info?.usage ? usageRemainingPercent(info.usage) : null;
        return {
            id: entry.id,
            name: entry.name,
            busy: activeGenerationKeys.has(trimmed),
            perUse: entry.billingMode === 'per-use',
            remainingPercent,
        };
    }), [vaultKeys, keyPool.members, activeGenerationKeys]);
    const activeGlobalKeyEntry = useMemo(
        () => vaultKeys.find(item => item.key.trim() === apiKey.trim()) || null,
        [vaultKeys, apiKey],
    );
    const autoKeyLabel = keyPool.config.enabled
        ? t('自动（Key 池）')
        : activeGlobalKeyEntry
            ? t('默认（{0}）', [activeGlobalKeyEntry.name])
            : t('默认密钥');
    return {
        keyPool, activeGenerationKeys, selectedKeyEntry, perUseChannel, effectiveApiKey,
        keyControl: { keyOptions: generationKeyOptions, selectedKeyId, onSelectKeyId: setSelectedKeyId, autoKeyLabel },
    };
}

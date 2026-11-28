import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bot,
  Check,
  Eye,
  EyeOff,
  Plug,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { AGENT_PROVIDER_PRESETS, type AgentProviderPreset } from '../../services/agentProviders';
import {
  displayModelName,
  formatModelOptionTitle,
  mergePromptAgentModelCapabilities,
  previewPromptAgentEndpoint,
  promptAgentService,
  type ComicStoryboardAiConfig,
  type ComicStoryboardAiMode,
  type ComicStoryboardRuleSource,
  type PromptAgentCustomApi,
  type PromptAgentCustomModel,
  type PromptAgentCustomProvider,
  type PromptAgentModel,
  type PromptAgentModelCreativeDirect,
  type PromptAgentProbeResult,
} from '../../services/promptAgent';
import { AgentConnectionForm } from '../AgentConnectionForm';
import { InlineSpinner } from '../DesignSystem';
import { useModalA11y, isTopmostModal } from '../useModalA11y';

interface ComicAiConfigModalProps {
  open: boolean;
  initialConfig: ComicStoryboardAiConfig | null;
  onClose: () => void;
  onSaved: (next: ComicStoryboardAiConfig) => void;
  notify: (message: string, type?: 'success' | 'error') => void;
}

const modelKey = (provider: string, model: string) => `${provider}::${model}`;

const emptyNewProvider = (): PromptAgentCustomProvider => ({
  name: '',
  baseUrl: '',
  api: 'openai-completions',
  apiKey: '',
  headers: {},
  models: [],
  select: false,
});

const FIELD_CLASS =
  'w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-800 outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:focus:border-indigo-400';

const POLICY_OPTIONS: Array<{ id: PromptAgentModelCreativeDirect; label: string }> = [
  { id: 'inherit', label: '跟随全局' },
  { id: 'on', label: '支持并开启' },
  { id: 'off', label: '不支持（关闭）' },
];

/**
 * 漫画「AI 整页编排」独立模型与破限配置弹窗。
 * 支持：继承创作助手 / 选择已保存 API（可原地新增连接而不改动助手默认模型）/ 漫画独立 API 配置；
 * 破限模式按模型单独记住（创作助手与漫画共享模型级配置），并支持选用全局规则、规则库预设或漫画专用规则。
 */
export const ComicAiConfigModal: React.FC<ComicAiConfigModalProps> = ({
  open,
  initialConfig,
  onClose,
  onSaved,
  notify,
}) => {
  useLanguage();
  const modalRef = useModalA11y<HTMLDivElement>(open);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [fetchingCustomModels, setFetchingCustomModels] = useState(false);

  const [serverConfig, setServerConfig] = useState<ComicStoryboardAiConfig | null>(initialConfig);
  const [availableModels, setAvailableModels] = useState<PromptAgentModel[]>([]);
  const [assistantSummary, setAssistantSummary] = useState<{ configured: boolean; provider: string; providerName: string; model: string }>({
    configured: false,
    provider: '',
    providerName: '',
    model: '',
  });

  // 表单草稿状态
  const [mode, setMode] = useState<ComicStoryboardAiMode>('inherit');
  const [savedProvider, setSavedProvider] = useState('');
  const [savedModel, setSavedModel] = useState('');
  const [savedQuery, setSavedQuery] = useState('');

  // 独立配置草稿
  const [customName, setCustomName] = useState('');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customApi, setCustomApi] = useState<PromptAgentCustomApi>('openai-completions');
  const [customApiKey, setCustomApiKey] = useState('');
  const [customClearApiKey, setCustomClearApiKey] = useState(false);
  const [customApiKeyConfigured, setCustomApiKeyConfigured] = useState(false);
  const [showCustomKey, setShowCustomKey] = useState(false);
  const [customModel, setCustomModel] = useState('');
  const [customHeaders, setCustomHeaders] = useState<Record<string, string>>({});
  const [customCreativeDirect, setCustomCreativeDirect] = useState(false);
  const [customDiscovered, setCustomDiscovered] = useState<PromptAgentCustomModel[]>([]);
  const [customModelSearch, setCustomModelSearch] = useState('');

  // 按模型破限配置草稿（provider::model -> inherit | on | off）
  const [modelPolicyDrafts, setModelPolicyDrafts] = useState<Record<string, PromptAgentModelCreativeDirect>>({});
  const [dirtyPolicyKeys, setDirtyPolicyKeys] = useState<Set<string>>(new Set());

  // 破限规则来源草稿
  const [ruleSource, setRuleSource] = useState<ComicStoryboardRuleSource>('global');
  const [rulePresetId, setRulePresetId] = useState('');
  const [ruleCustomText, setRuleCustomText] = useState('');

  // 测试结果
  const [probeResult, setProbeResult] = useState<PromptAgentProbeResult | null>(null);

  // 内嵌「新建已保存 API 连接」子视图（默认 select: false，不篡改创作助手默认模型）
  const [addingConnection, setAddingConnection] = useState(false);
  const [newConnBusy, setNewConnBusy] = useState(false);
  const [newConnDraft, setNewConnDraft] = useState<PromptAgentCustomProvider>(emptyNewProvider);
  const [newConnDiscovered, setNewConnDiscovered] = useState<PromptAgentCustomModel[]>([]);
  const [newConnResult, setNewConnResult] = useState<PromptAgentProbeResult | null>(null);
  const newConnDraftRef = useRef(newConnDraft);
  newConnDraftRef.current = newConnDraft;

  const hydrateFromConfig = (cfg: ComicStoryboardAiConfig, modelsList: PromptAgentModel[]) => {
    setServerConfig(cfg);
    setAvailableModels(modelsList);
    setMode(cfg.mode);
    setSavedProvider(cfg.provider || modelsList[0]?.provider || '');
    setSavedModel(cfg.model || modelsList[0]?.id || '');
    setCustomName(cfg.custom.name || '');
    setCustomBaseUrl(cfg.custom.baseUrl || '');
    setCustomApi(cfg.custom.api || 'openai-completions');
    setCustomApiKey('');
    setCustomClearApiKey(false);
    setCustomApiKeyConfigured(Boolean(cfg.custom.apiKeyConfigured));
    setCustomModel(cfg.custom.model || '');
    setCustomHeaders({ ...(cfg.custom.headers || {}) });
    setCustomCreativeDirect(Boolean(cfg.custom.creativeDirect));
    setRuleSource(cfg.creativeDirectRuleSource || 'global');
    setRulePresetId(cfg.creativeDirectPresetId || '');
    setRuleCustomText(cfg.creativeDirectCustomRules || '');
    const map: Record<string, PromptAgentModelCreativeDirect> = { ...(cfg.modelCreativeDirectMap || {}) };
    for (const m of modelsList) {
      const k = modelKey(m.provider, m.id);
      if (m.creativeDirect && !map[k]) map[k] = m.creativeDirect;
    }
    setModelPolicyDrafts(map);
    setDirtyPolicyKeys(new Set());
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [cfg, modelsList, agentCfg] = await Promise.all([
        promptAgentService.getComicStoryboardConfig(),
        promptAgentService.getAvailableModels(),
        promptAgentService.getConfig(),
      ]);
      hydrateFromConfig(cfg, modelsList);
      const activeAgentModel = modelsList.find(m => m.provider === agentCfg.provider && m.id === agentCfg.model);
      setAssistantSummary({
        configured: agentCfg.configured,
        provider: agentCfg.provider,
        providerName: activeAgentModel?.providerName || agentCfg.provider,
        model: agentCfg.model,
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : t('读取漫画 AI 配置失败'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setProbeResult(null);
    setAddingConnection(false);
    setCustomDiscovered([]);
    setCustomModelSearch('');
    setSavedQuery('');
    setShowCustomKey(false);
    void loadAll();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isTopmostModal(modalRef.current)) {
        event.preventDefault();
        if (addingConnection) {
          setAddingConnection(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, addingConnection, onClose, modalRef]);

  const filteredSavedModels = useMemo(() => {
    const q = savedQuery.trim().toLowerCase();
    if (!q) return availableModels;
    return availableModels.filter(m =>
      `${m.id} ${m.name} ${m.providerName || m.provider}`.toLowerCase().includes(q),
    );
  }, [availableModels, savedQuery]);

  const filteredCustomDiscovered = useMemo(() => {
    const q = customModelSearch.trim().toLowerCase();
    if (!q) return customDiscovered.slice(0, 80);
    return customDiscovered.filter(m => `${m.id} ${m.name || ''}`.toLowerCase().includes(q)).slice(0, 80);
  }, [customDiscovered, customModelSearch]);

  const globalCreativeDirect = serverConfig?.globalCreativeDirect !== false;

  const getDraftModelPolicy = (provider: string, model: string): PromptAgentModelCreativeDirect => {
    if (!provider || !model) return 'inherit';
    return modelPolicyDrafts[modelKey(provider, model)] || 'inherit';
  };

  const setDraftModelPolicy = (provider: string, model: string, policy: PromptAgentModelCreativeDirect) => {
    if (!provider || !model) return;
    const k = modelKey(provider, model);
    setModelPolicyDrafts(prev => ({ ...prev, [k]: policy }));
    setDirtyPolicyKeys(prev => {
      const next = new Set(prev);
      next.add(k);
      return next;
    });
  };

  // 当前草稿选中模型的破限解析结果
  const activeTarget = useMemo(() => {
    if (mode === 'custom') {
      return {
        provider: 'comic-storyboard-custom',
        model: customModel.trim(),
        policy: (customCreativeDirect ? 'on' : 'off') as PromptAgentModelCreativeDirect,
        effective: customCreativeDirect,
      };
    }
    const targetProvider = mode === 'saved' ? savedProvider : assistantSummary.provider;
    const targetModel = mode === 'saved' ? savedModel : assistantSummary.model;
    const policy = getDraftModelPolicy(targetProvider, targetModel);
    const effective = policy === 'off' ? false : policy === 'on' ? true : globalCreativeDirect;
    return { provider: targetProvider, model: targetModel, policy, effective };
  }, [mode, customModel, customCreativeDirect, savedProvider, savedModel, assistantSummary, modelPolicyDrafts, globalCreativeDirect]);

  const buildPayload = () => {
    const patches: Array<{ provider: string; model: string; mode: PromptAgentModelCreativeDirect }> = [];
    for (const k of dirtyPolicyKeys) {
      const sep = k.indexOf('::');
      if (sep <= 0) continue;
      const p = k.slice(0, sep);
      const m = k.slice(sep + 2);
      if (p && m) patches.push({ provider: p, model: m, mode: modelPolicyDrafts[k] || 'inherit' });
    }
    return {
      mode,
      provider: savedProvider,
      model: savedModel,
      custom: {
        name: customName.trim(),
        baseUrl: customBaseUrl.trim(),
        api: customApi,
        model: customModel.trim(),
        headers: customHeaders,
        creativeDirect: customCreativeDirect,
        ...(customClearApiKey ? { clearApiKey: true } : customApiKey.trim() ? { apiKey: customApiKey.trim() } : {}),
      },
      creativeDirectRuleSource: ruleSource,
      creativeDirectPresetId: rulePresetId,
      creativeDirectCustomRules: ruleCustomText,
      ...(patches.length ? { modelCreativeDirectPatch: patches } : {}),
    };
  };

  const handleSave = async () => {
    if (mode === 'saved' && (!savedProvider || !savedModel)) {
      notify(t('请先选择一个已保存的模型'), 'error');
      return;
    }
    if (mode === 'custom' && (!customBaseUrl.trim() || !customModel.trim())) {
      notify(t('请先填写独立配置的 API 地址与模型 ID'), 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await promptAgentService.saveComicStoryboardConfig(buildPayload());
      window.dispatchEvent(new CustomEvent('nai-agent-runtime-changed'));
      onSaved(saved);
      notify(t('漫画 AI 编排配置已保存'));
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : t('保存漫画 AI 配置失败'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setProbeResult(null);
    try {
      const result = await promptAgentService.testComicStoryboardConfig(buildPayload());
      setProbeResult(result);
    } catch (error) {
      setProbeResult({
        ok: false,
        message: error instanceof Error ? error.message : t('连接测试失败'),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleFetchCustomModels = async () => {
    if (!customBaseUrl.trim()) {
      notify(t('请先填写 API 地址'), 'error');
      return;
    }
    setFetchingCustomModels(true);
    try {
      const res = await promptAgentService.fetchComicStoryboardCustomModels({
        baseUrl: customBaseUrl.trim(),
        api: customApi,
        headers: customHeaders,
        ...(customClearApiKey ? { clearApiKey: true } : customApiKey.trim() ? { apiKey: customApiKey.trim() } : {}),
      });
      if (res.baseUrl) setCustomBaseUrl(res.baseUrl);
      setCustomDiscovered(res.models);
      if (!customModel.trim() && res.models[0]?.id) {
        setCustomModel(res.models[0].id);
      }
      notify(t('已获取 {0} 个模型', [res.models.length]));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('获取模型失败'), 'error');
    } finally {
      setFetchingCustomModels(false);
    }
  };

  // 内嵌新建已保存 API 连接
  const openAddConnection = () => {
    setNewConnDraft(emptyNewProvider());
    setNewConnDiscovered([]);
    setNewConnResult(null);
    setAddingConnection(true);
  };

  const handleFetchNewConn = async () => {
    const snapshot = JSON.stringify(newConnDraft);
    setNewConnBusy(true);
    try {
      const res = await promptAgentService.fetchCustomProviderModels(newConnDraft);
      if (JSON.stringify(newConnDraftRef.current) !== snapshot) return;
      setNewConnDiscovered(res.models);
      setNewConnDraft(prev => ({
        ...prev,
        baseUrl: res.baseUrl || prev.baseUrl,
        models: prev.models.some(m => m.id)
          ? prev.models.filter(m => m.id).map(m => {
            const found = res.models.find(item => item.id.toLowerCase() === m.id.toLowerCase());
            return found ? mergePromptAgentModelCapabilities(m, found) : m;
          })
          : res.models.slice(0, 1),
      }));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('获取模型失败'), 'error');
    } finally {
      setNewConnBusy(false);
    }
  };

  const handleTestNewConn = async () => {
    setNewConnBusy(true);
    const snapshot = JSON.stringify(newConnDraft);
    try {
      const res = await promptAgentService.testCustomProvider(newConnDraft);
      if (JSON.stringify(newConnDraftRef.current) === snapshot) setNewConnResult(res);
    } catch (error) {
      if (JSON.stringify(newConnDraftRef.current) === snapshot) {
        setNewConnResult({ ok: false, message: error instanceof Error ? error.message : t('连接测试失败') });
      }
    } finally {
      setNewConnBusy(false);
    }
  };

  const finishNewConnection = async (providerId: string, modelId: string) => {
    const modelsList = await promptAgentService.getAvailableModels();
    setAvailableModels(modelsList);
    const mapNext: Record<string, PromptAgentModelCreativeDirect> = { ...modelPolicyDrafts };
    for (const m of modelsList) {
      if (m.creativeDirect) mapNext[modelKey(m.provider, m.id)] = m.creativeDirect;
    }
    setModelPolicyDrafts(mapNext);
    setMode('saved');
    setSavedProvider(providerId);
    setSavedModel(modelId);
    setAddingConnection(false);
    window.dispatchEvent(new CustomEvent('nai-agent-runtime-changed'));
    notify(t('已保存 API 连接并选中用于漫画编排'));
  };

  const handleSaveNewConn = async () => {
    setNewConnBusy(true);
    try {
      const res = await promptAgentService.saveCustomProvider(newConnDraft) as { provider?: PromptAgentCustomProvider };
      const createdProviderId = res.provider?.id || '';
      const firstModelId = res.provider?.models?.[0]?.id || newConnDraft.models[0]?.id || '';
      if (createdProviderId && firstModelId) {
        await finishNewConnection(createdProviderId, firstModelId);
      } else {
        setAddingConnection(false);
        await loadAll();
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('保存连接失败'), 'error');
    } finally {
      setNewConnBusy(false);
    }
  };

  const handleSaveNewConnPreset = async (preset: AgentProviderPreset, apiKey: string) => {
    setNewConnBusy(true);
    try {
      const target: PromptAgentCustomProvider = {
        id: `custom-${preset.id}-preset`,
        name: preset.name,
        baseUrl: preset.baseUrl,
        api: preset.api,
        apiKey,
        headers: {},
        models: [],
        select: false,
      };
      const fetched = await promptAgentService.fetchCustomProviderModels(target);
      const first = fetched.models[0];
      if (!first) throw new Error(t('接口未返回任何模型'));
      const res = await promptAgentService.saveCustomProvider({
        ...target,
        baseUrl: fetched.baseUrl || preset.baseUrl,
        models: [first],
      }) as { provider?: PromptAgentCustomProvider };
      await finishNewConnection(res.provider?.id || target.id!, first.id);
    } catch (error) {
      notify(error instanceof Error ? error.message : t('保存连接失败'), 'error');
    } finally {
      setNewConnBusy(false);
    }
  };

  if (!open) return null;

  const presets = serverConfig?.creativeDirectPresets || [];

  return createPortal(
    <div
      className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:p-5"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('漫画 AI 整页模型配置')}
        className="appearance-panel flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-gray-200/90 bg-white shadow-2xl dark:border-gray-700/90 dark:bg-gray-900"
      >
        {/* 顶栏 */}
        <div className="flex flex-none items-center justify-between gap-2 border-b border-gray-200/80 px-4 py-3 dark:border-gray-800">
          <div className="flex min-w-0 items-center gap-2">
            {addingConnection && (
              <button
                type="button"
                aria-label={t('返回漫画 AI 配置')}
                onClick={() => setAddingConnection(false)}
                className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <Bot className="h-4 w-4 shrink-0 text-indigo-500" />
            <h2 className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">
              {addingConnection ? t('新建已保存 API 连接') : t('漫画 AI 整页模型配置')}
            </h2>
          </div>
          <button
            type="button"
            aria-label={t('关闭')}
            onClick={onClose}
            className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 正文 */}
        {addingConnection ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4">
            <AgentConnectionForm
              value={newConnDraft}
              onChange={setNewConnDraft}
              busy={newConnBusy}
              onTest={() => void handleTestNewConn()}
              onFetch={() => void handleFetchNewConn()}
              onSave={() => void handleSaveNewConn()}
              result={newConnResult}
              discovered={newConnDiscovered}
              onSavePreset={(preset, key) => void handleSaveNewConnPreset(preset, key)}
            />
          </div>
        ) : loading ? (
          <div className="flex min-h-[220px] flex-1 items-center justify-center">
            <InlineSpinner label={t('加载中…')} />
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-xs">
            {/* 1. 三模式来源切换 */}
            <div
              role="tablist"
              aria-label={t('漫画 AI 模型来源')}
              className="grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-gray-800/90"
            >
              {([
                { id: 'inherit', label: '继承创作助手' },
                { id: 'saved', label: '已保存 API' },
                { id: 'custom', label: '独立配置' },
              ] as Array<{ id: ComicStoryboardAiMode; label: string }>).map(item => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === item.id}
                  onClick={() => { setMode(item.id); setProbeResult(null); }}
                  className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${mode === item.id ? 'bg-white text-indigo-600 shadow-xs dark:bg-gray-900 dark:text-indigo-300' : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100'}`}
                >
                  {t(item.label)}
                </button>
              ))}
            </div>

            {/* 2A. 继承创作助手 */}
            {mode === 'inherit' && (
              <div className="space-y-3 rounded-xl border border-gray-200/80 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-800/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-gray-700 dark:text-gray-200">{t('当前创作助手模型')}</span>
                  {assistantSummary.configured ? (
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {displayModelName(assistantSummary.model)}
                    </span>
                  ) : (
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                      {t('尚未配置')}
                    </span>
                  )}
                </div>
                {assistantSummary.configured ? (
                  <div className="space-y-2 border-t border-gray-200/70 pt-2.5 dark:border-gray-700/70">
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                      {assistantSummary.providerName} · <span className="font-mono">{assistantSummary.model}</span>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-gray-700 dark:text-gray-200">{t('该模型破限模式')}</span>
                        <span className="text-[11px] text-gray-400">
                          {globalCreativeDirect ? t('全局默认：开') : t('全局默认：关')}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t('该模型破限模式')}>
                        {POLICY_OPTIONS.map(opt => {
                          const active = getDraftModelPolicy(assistantSummary.provider, assistantSummary.model) === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setDraftModelPolicy(assistantSummary.provider, assistantSummary.model, opt.id)}
                              className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${active ? (opt.id === 'off' ? 'border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-500 dark:bg-rose-950/50 dark:text-rose-200' : 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200') : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'}`}
                            >
                              {t(opt.label)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setMode('custom')}
                      className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 dark:border-indigo-700 dark:bg-gray-900 dark:text-indigo-300"
                    >
                      {t('改为独立配置')}
                    </button>
                    <button
                      type="button"
                      onClick={openAddConnection}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-700 hover:border-indigo-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                    >
                      <Plug className="h-3 w-3" />
                      <span>{t('新建 API 连接')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 2B. 选择已保存 API */}
            {mode === 'saved' && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      aria-label={t('搜索已保存的模型')}
                      value={savedQuery}
                      onChange={e => setSavedQuery(e.target.value)}
                      placeholder={t('搜索已保存的连接或模型…')}
                      className={`${FIELD_CLASS} pl-8`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={openAddConnection}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-indigo-300 bg-indigo-50/70 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('新建连接')}</span>
                  </button>
                </div>

                {filteredSavedModels.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-200 px-3 py-6 text-center text-gray-400 dark:border-gray-700">
                    {availableModels.length === 0 ? t('暂无已保存的 API 连接，可点击右上「新建连接」或切换至「独立配置」') : t('没有匹配的模型')}
                  </div>
                ) : (
                  <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-gray-200/80 bg-gray-50/40 p-1.5 dark:border-gray-800 dark:bg-gray-950/30">
                    {filteredSavedModels.map(item => {
                      const selected = item.provider === savedProvider && item.id === savedModel;
                      const policy = getDraftModelPolicy(item.provider, item.id);
                      return (
                        <button
                          key={`${item.provider}::${item.id}`}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => { setSavedProvider(item.provider); setSavedModel(item.id); setProbeResult(null); }}
                          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition ${selected ? 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-400/70 dark:bg-indigo-950/60 dark:text-indigo-100' : 'text-gray-700 hover:bg-white dark:text-gray-200 dark:hover:bg-gray-800/80'}`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold">{formatModelOptionTitle(item, availableModels)}</div>
                            <div className="truncate text-[11px] text-gray-500 dark:text-gray-400">
                              {item.providerName || item.provider}
                            </div>
                          </div>
                          {policy === 'on' && (
                            <span className="shrink-0 rounded bg-amber-100/90 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                              {t('破限开')}
                            </span>
                          )}
                          {policy === 'off' && (
                            <span className="shrink-0 rounded bg-gray-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-400">
                              {t('禁破限')}
                            </span>
                          )}
                          {selected && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-300" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {savedProvider && savedModel && (
                  <div className="space-y-1.5 rounded-xl border border-gray-200/80 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-800/40">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-700 dark:text-gray-200">
                        {t('所选模型破限模式')} · <span className="font-mono text-indigo-600 dark:text-indigo-300">{displayModelName(savedModel)}</span>
                      </span>
                      <span className="text-[11px] text-gray-400">
                        {globalCreativeDirect ? t('全局：开') : t('全局：关')}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t('所选模型破限模式')}>
                      {POLICY_OPTIONS.map(opt => {
                        const active = getDraftModelPolicy(savedProvider, savedModel) === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setDraftModelPolicy(savedProvider, savedModel, opt.id)}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${active ? (opt.id === 'off' ? 'border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-500 dark:bg-rose-950/50 dark:text-rose-200' : 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200') : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'}`}
                          >
                            {t(opt.label)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2C. 独立配置 */}
            {mode === 'custom' && (
              <div className="space-y-3 rounded-xl border border-gray-200/80 bg-gray-50/60 p-3 dark:border-gray-800 dark:bg-gray-800/30">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="font-semibold text-gray-600 dark:text-gray-300">{t('快速填充提供商（可选）')}</span>
                    <select
                      aria-label={t('快速填充提供商')}
                      value=""
                      onChange={e => {
                        const preset = AGENT_PROVIDER_PRESETS.find(item => item.id === e.target.value);
                        if (!preset) return;
                        setCustomBaseUrl(preset.baseUrl);
                        setCustomApi(preset.api);
                        if (!customName.trim()) setCustomName(preset.name);
                      }}
                      className={FIELD_CLASS}
                    >
                      <option value="">{t('手动填写或选常用服务…')}</option>
                      {AGENT_PROVIDER_PRESETS.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-gray-600 dark:text-gray-300">{t('接口协议')}</span>
                    <select
                      aria-label={t('漫画独立配置接口协议')}
                      value={customApi}
                      onChange={e => setCustomApi(e.target.value as PromptAgentCustomApi)}
                      className={FIELD_CLASS}
                    >
                      <option value="openai-completions">{t('OpenAI Chat（默认）')}</option>
                      <option value="openai-responses">OpenAI Responses</option>
                      <option value="anthropic-messages">Anthropic Messages</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-gray-600 dark:text-gray-300">{t('API 地址')}</span>
                  <input
                    type="text"
                    aria-label={t('漫画独立配置 API 地址')}
                    value={customBaseUrl}
                    onChange={e => setCustomBaseUrl(e.target.value)}
                    placeholder="https://api.example.com/v1"
                    className={`${FIELD_CLASS} font-mono`}
                  />
                </label>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-gray-600 dark:text-gray-300">API Key</span>
                    {customApiKeyConfigured && !customClearApiKey && (
                      <button
                        type="button"
                        onClick={() => { setCustomClearApiKey(true); setCustomApiKey(''); }}
                        className="text-[11px] font-medium text-rose-500 hover:underline"
                      >
                        {t('清除已保存 Key')}
                      </button>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type={showCustomKey ? 'text' : 'password'}
                      aria-label={t('漫画独立配置 API Key')}
                      value={customApiKey}
                      onChange={e => { setCustomApiKey(e.target.value); if (e.target.value) setCustomClearApiKey(false); }}
                      placeholder={customApiKeyConfigured && !customClearApiKey ? t('已加密保存，留空保持不变') : t('填写 Key，本机无鉴权服务可留空')}
                      autoComplete="new-password"
                      className={`${FIELD_CLASS} min-w-0 flex-1 font-mono`}
                    />
                    <button
                      type="button"
                      aria-label={showCustomKey ? t('隐藏 API Key') : t('显示 API Key')}
                      onClick={() => setShowCustomKey(v => !v)}
                      className="rounded-xl border border-gray-200 bg-white px-2.5 text-gray-500 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400"
                    >
                      {showCustomKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-gray-600 dark:text-gray-300">{t('模型 ID')}</span>
                    <button
                      type="button"
                      disabled={fetchingCustomModels || !customBaseUrl.trim()}
                      onClick={() => void handleFetchCustomModels()}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2 py-1 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 disabled:opacity-40 dark:border-indigo-800 dark:bg-gray-900 dark:text-indigo-300"
                    >
                      {fetchingCustomModels ? <InlineSpinner className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
                      <span>{t('获取模型')}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    aria-label={t('漫画独立配置模型 ID')}
                    value={customModel}
                    onChange={e => setCustomModel(e.target.value)}
                    placeholder={t('例如：deepseek-chat / gemini-2.5-pro')}
                    className={`${FIELD_CLASS} font-mono`}
                  />
                  {customDiscovered.length > 0 && (
                    <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
                      <input
                        type="text"
                        aria-label={t('筛选发现的模型')}
                        value={customModelSearch}
                        onChange={e => setCustomModelSearch(e.target.value)}
                        placeholder={t('筛选获取到的模型…')}
                        className="w-full border-b border-gray-200 bg-transparent px-2.5 py-1.5 text-[11px] outline-none dark:border-gray-700 dark:text-gray-100"
                      />
                      <div className="max-h-36 overflow-y-auto p-1">
                        {filteredCustomDiscovered.map(m => {
                          const picked = customModel.trim().toLowerCase() === m.id.toLowerCase();
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setCustomModel(m.id)}
                              className={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-left font-mono text-[11px] ${picked ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200' : 'text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800'}`}
                            >
                              <span className="truncate">{m.id}</span>
                              {picked && <Check className="h-3 w-3 shrink-0 text-indigo-500" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 独立配置模型破限开关 */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-gray-200/80 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900">
                  <div className="flex items-center gap-1.5 font-semibold text-gray-800 dark:text-gray-100">
                    {customCreativeDirect ? <ShieldAlert className="h-3.5 w-3.5 text-amber-500" /> : <ShieldOff className="h-3.5 w-3.5 text-gray-400" />}
                    <span>{t('此模型开启破限模式')}</span>
                  </div>
                  <div className="inline-flex rounded-lg border border-gray-200 bg-gray-100 p-0.5 dark:border-gray-700 dark:bg-gray-800" role="group" aria-label={t('独立模型破限开关')}>
                    <button
                      type="button"
                      aria-pressed={!customCreativeDirect}
                      onClick={() => setCustomCreativeDirect(false)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${!customCreativeDirect ? 'bg-white text-gray-800 shadow-xs dark:bg-gray-700 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}
                    >
                      {t('不支持 / 关')}
                    </button>
                    <button
                      type="button"
                      aria-pressed={customCreativeDirect}
                      onClick={() => setCustomCreativeDirect(true)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${customCreativeDirect ? 'bg-amber-500 text-white shadow-xs' : 'text-gray-500 dark:text-gray-400'}`}
                    >
                      {t('开启破限')}
                    </button>
                  </div>
                </div>

                <details className="text-[11px] text-gray-500 dark:text-gray-400">
                  <summary className="cursor-pointer font-medium select-none hover:text-indigo-600 dark:hover:text-indigo-300">
                    {t('高级设置（备注名与请求头）')}
                  </summary>
                  <div className="mt-2 space-y-2">
                    <label className="block space-y-1">
                      <span>{t('连接备注名')}</span>
                      <input
                        type="text"
                        value={customName}
                        onChange={e => setCustomName(e.target.value)}
                        placeholder={t('可选，默认显示域名')}
                        className={FIELD_CLASS}
                      />
                    </label>
                    <p className="break-all text-[10px]">
                      {t('请求地址：{0}', [previewPromptAgentEndpoint(customBaseUrl, customApi) || t('填写地址后预览')])}
                    </p>
                    <div className="flex items-center justify-between">
                      <span>{t('附加请求头')}</span>
                      <button
                        type="button"
                        onClick={() => setCustomHeaders(prev => ({ ...prev, [`X-Custom-${Object.keys(prev).length + 1}`]: '' }))}
                        className="rounded px-2 py-0.5 font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
                      >
                        {t('＋ 添加')}
                      </button>
                    </div>
                    {Object.entries(customHeaders).map(([k, v], idx) => (
                      <div key={idx} className="flex gap-1.5">
                        <input
                          aria-label={t('请求头名称 {0}', [idx + 1])}
                          value={k}
                          onChange={e => setCustomHeaders(prev => Object.fromEntries(Object.entries(prev).map((entry, i) => i === idx ? [e.target.value, v] : entry)))}
                          className={`${FIELD_CLASS} min-w-0 flex-1`}
                        />
                        <input
                          aria-label={t('请求头值 {0}', [idx + 1])}
                          value={v}
                          onChange={e => setCustomHeaders(prev => ({ ...prev, [k]: e.target.value }))}
                          className={`${FIELD_CLASS} min-w-0 flex-1`}
                        />
                        <button
                          type="button"
                          aria-label={t('删除请求头 {0}', [k])}
                          onClick={() => setCustomHeaders(prev => Object.fromEntries(Object.entries(prev).filter(([key]) => key !== k)))}
                          className="rounded-lg px-2 text-gray-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </details>
              </div>
            )}

            {/* 3. 破限规则来源选择（仅当当前选中模型解析为开启破限时展开） */}
            <div className={`space-y-2 rounded-xl border p-3 ${activeTarget.effective ? 'border-amber-200/90 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20' : 'border-gray-200/80 bg-gray-50/40 dark:border-gray-800 dark:bg-gray-800/20'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-gray-800 dark:text-gray-100">
                  {activeTarget.effective ? <ShieldAlert className="h-3.5 w-3.5 text-amber-500" /> : <ShieldOff className="h-3.5 w-3.5 text-gray-400" />}
                  <span>{t('破限规则正文')}</span>
                </span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${activeTarget.effective ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200' : 'bg-gray-200/80 text-gray-500 dark:bg-gray-800 dark:text-gray-400'}`}>
                  {activeTarget.effective ? t('当前模型将注入破限') : t('当前模型已关闭破限')}
                </span>
              </div>

              {activeTarget.effective && (
                <div className="space-y-2">
                  <select
                    aria-label={t('漫画破限规则来源')}
                    value={ruleSource === 'preset' ? `preset:${rulePresetId}` : ruleSource}
                    onChange={e => {
                      const val = e.target.value;
                      if (val === 'global') {
                        setRuleSource('global');
                      } else if (val === 'custom') {
                        setRuleSource('custom');
                        if (!ruleCustomText.trim() && serverConfig?.creativeDirectRulesDefault) {
                          setRuleCustomText(serverConfig.creativeDirectRulesDefault);
                        }
                      } else if (val.startsWith('preset:')) {
                        setRuleSource('preset');
                        setRulePresetId(val.slice('preset:'.length));
                      }
                    }}
                    className={FIELD_CLASS}
                  >
                    <option value="global">{t('跟随创作助手当前破限规则')}</option>
                    {presets.map(p => (
                      <option key={p.id} value={`preset:${p.id}`}>{t('规则库：{0}', [p.name])}</option>
                    ))}
                    <option value="custom">{t('漫画专用自定义规则')}</option>
                  </select>

                  {ruleSource === 'custom' && (
                    <div className="space-y-1.5">
                      <textarea
                        rows={5}
                        aria-label={t('漫画专用破限规则正文')}
                        value={ruleCustomText}
                        onChange={e => setRuleCustomText(e.target.value)}
                        placeholder={t('输入用于漫画分镜编排的破限规则正文…')}
                        className={`${FIELD_CLASS} font-mono`}
                      />
                      {serverConfig?.creativeDirectRulesDefault && (
                        <button
                          type="button"
                          onClick={() => setRuleCustomText(serverConfig.creativeDirectRulesDefault)}
                          className="text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-300"
                        >
                          {t('填入内置默认规则')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 测试反馈 */}
            {probeResult && (
              <div
                role="status"
                className={`rounded-xl px-3 py-2 text-[11px] ${probeResult.ok ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'}`}
              >
                <div>{probeResult.message}</div>
                {probeResult.elapsedMs !== undefined && (
                  <div className="mt-0.5 opacity-75">{probeResult.elapsedMs}ms</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 底部操作栏（非内嵌添加连接时显示） */}
        {!addingConnection && (
          <div className="flex flex-none items-center justify-between gap-2 border-t border-gray-200/80 px-4 py-3 dark:border-gray-800">
            <button
              type="button"
              disabled={loading || testing || saving}
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            >
              {testing && <InlineSpinner className="h-3 w-3" />}
              <span>{testing ? t('测试中…') : t('测试连接')}</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
              >
                {t('取消')}
              </button>
              <button
                type="button"
                disabled={loading || saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-40"
              >
                {saving && <InlineSpinner className="h-3 w-3 text-white" />}
                <span>{t('保存配置')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

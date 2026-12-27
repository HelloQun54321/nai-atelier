import { confirmationCostScope } from '../services/dailyConfirmation';
import { t, useLanguage, getLanguage } from '../services/i18n';
import { useAlertDialogEffect } from './ConfirmDialog';
import './AgentSurface.css';
import { getAgentActiveView, getAgentViewLabel, subscribeAgentView } from '../services/agentCommands';
import { getComicAgentSnapshot, subscribeComicAgentSnapshot } from '../services/comicAgentContext';
import { findComicSession, openWorkspaceSession, rememberComicSession } from '../services/comicArtistSessions';
import { ComicArtistActions } from './agent/ComicArtistActions';
import { normalizeAgentGenerationResult, agentGenerationFailure, agentOperationError } from '../services/agentOperation.mjs';
import { getAgentContextUsage } from '../services/agentContextUsage';
import { AgentProjectImage } from './AgentProjectImage';
import { InlineSpinner } from './DesignSystem';
import { extractAgentMedia } from '../services/agentMedia';
import { agentAttachmentsText, isImageFile, prepareAgentFile, splitAgentAttachmentSegments, stripAgentAttachmentText, MAX_IMAGE_ATTACHMENTS, MAX_TEXT_ATTACHMENTS, MAX_TEXT_CHARS, type AgentAttachment, type AgentTextAttachment } from '../services/agentAttachments';
import { findCharacterMention, matchCatalogCharacters, matchCustomCharacters, matchLooseCatalogEntries, mergeCharacterMentionOptions, toAgentCharacterReference, type AgentCharacterMentionOption, type AgentCharacterMentionQuery } from '../services/agentCharacterMentions';
import { getNaiModelInfo, getRuntimeNaiModelInfo } from '../services/naiModels';
import { getNaiRuntimeConfig } from '../services/naiRuntime';
import { getCharacterDictionaryEntries, preloadTagDictionary, searchCharacterDictionary, type CharacterDictionaryEntry } from '../services/tagDictionary';
import { promptAgentCoordinator } from '../services/promptAgentCoordinator';
import { applyAgentPromptChange, createAppliedAgentPromptChange, type AgentPromptChange } from '../services/agentPromptChanges.mjs';
import { AgentPromptChangeCard } from './AgentPromptDiff';
import { AgentQuestionHistory, AgentUserQuestionCard, type AgentQuestionDraft } from './AgentUserQuestionCard';
import { AgentChatDisplayOptions, AgentDisclosure, AgentLiveOutput, useAgentDisplayPreferences } from './AgentChatPreferences';
import { AgentPermissionSelect } from './AgentPermissionSelect';
import { AgentModelControl } from './AgentModelControl';
import { useAgentRuntimeRecheck } from './useAgentRuntimeRecheck';
import type { AgentDisplayPreferences } from '../services/agentDisplayPreferences';
import { isAgentTaskRunning, type AgentCharacterReference, type AgentPromptApplied, type AgentPromptApplication, type AgentPromptBeforeApply, type AgentPromptCheckpoint, type AgentQuestionAnswer, type AgentQuestionRequest, type PromptAgentEvent, type PromptAgentTask } from '../services/promptAgent';
import { appearanceScrollBehavior, getForceEmptySeed, getForceFreeResolution } from '../services/appearancePreferences';
import { beginSidebarTransition, endSidebarTransition } from '../services/sidebarTransition';
import { beginExportTarget } from '../services/exportLocation';
import { createUuid } from '../services/id';
import { hasExposedModalOutside, isTopmostModal } from './useModalA11y';
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PromptAgentDraft, PromptAgentGenerationResult, PromptChain } from '../types';
import { PromptAgentModel, PromptAgentMode, PromptAgentSession, PromptAgentThinkingLevel, PromptAgentUsage, PromptAgentVisionUsage, agentRuntimeWarning, displayModelName, promptAgentService } from '../services/promptAgent';
import { vibeService } from '../services/vibeService';
import { useMobileHistoryLayer } from './MobileUI';
import { useConfirmDialog } from './ConfirmDialog';
import { getMobileImageDisplayPreferences, setMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { readSafeModeStartupPreference } from '../services/safeModePreferences';
import { clearMobileThumbnailCache, getMobileCacheStats, setMobileCacheLimitMb } from '../services/mobileImageCache';
import { ArrowDown, ArrowUp, ArrowLeft, Bot, Check, ChevronDown, Copy, Download, Expand, ImagePlus, List, Minimize2, MoreVertical, Pencil, Play, Plus, RotateCcw, Square, Trash2, X } from 'lucide-react';
import { TOOLBAR_FIELD_CLASS } from './ToolbarPopover';

const AUTO_ATTACH_PASTE_CHARS = 4_000;
const AUTO_ATTACH_TOTAL_CHARS = 8_000;
type AgentSlashCommandId = 'compact' | 'cartoonist' | 'default';
const AGENT_SLASH_COMMANDS: ReadonlyArray<{ id: AgentSlashCommandId; display: string; names: readonly string[]; labelKey: string }> = [
  { id: 'compact', display: '/compact', names: ['compact', '压缩上下文'], labelKey: '压缩上下文' },
  { id: 'cartoonist', display: '/漫画家', names: ['漫画家', 'comic', 'cartoonist', '漫画家模式'], labelKey: '切换为漫画家模式' },
  { id: 'default', display: '/普通', names: ['普通', '退出漫画家', 'default', '普通模式'], labelKey: '退出漫画家模式' },
];
// 单行斜杠命令才拦截；/compact 不允许附带正文，模式命令可附带正文并在切换后发送。
const parseAgentSlashInput = (value: string): { command: AgentSlashCommandId; rest: string } | null => {
  const trimmed = value.trim();
  if (/[\r\n]/.test(trimmed) || !trimmed.startsWith('/')) return null;
  const match = /^\/([^\s]+)(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (!match) return null;
  const name = match[1].normalize('NFKC').toLocaleLowerCase();
  const rest = (match[2] || '').trim();
  if (name === 'compact') return rest ? null : { command: 'compact', rest: '' };
  if (name === '漫画家' || name === 'comic' || name === 'cartoonist') return { command: 'cartoonist', rest };
  if (name === '普通' || name === '退出漫画家' || name === 'default') return { command: 'default', rest };
  return null;
};
const nextPastedTextFileName = (existing: readonly AgentAttachment[]) => {
  const names = new Set(existing.map(item => item.name));
  if (!names.has('长文本.md')) return '长文本.md';
  let index = 2;
  while (names.has(`长文本-${index}.md`)) index += 1;
  return `长文本-${index}.md`;
};

const toAutoTextAttachment = (raw: string, existing: readonly AgentAttachment[]): AgentTextAttachment => {
  const truncated = raw.length > MAX_TEXT_CHARS;
  return {
    kind: 'text',
    data: '',
    mimeType: 'text/markdown',
    name: nextPastedTextFileName(existing),
    bytes: raw.length,
    text: truncated ? raw.slice(0, MAX_TEXT_CHARS) : raw,
    note: '文本文件',
    ...(truncated ? { truncated: true } : {}),
  };
};

interface PromptAgentPanelProps {
  open: boolean;
  onClose: () => void;
  draft: PromptAgentDraft;
  apiKey: string;
  onRunStart: (snapshot: PromptAgentDraft) => void;
  onFinalDraft: (draft: PromptAgentDraft, reviewOnly?: boolean, onApplied?: AgentPromptApplied, beforeApply?: AgentPromptBeforeApply) => void | Promise<void>;
  onPromptChange: (change: AgentPromptChange, direction: 'undo' | 'redo', beforeApply?: AgentPromptBeforeApply) => void | Promise<void>;
  onRequestGeneration: (draft: PromptAgentDraft, reason?: string, onApproved?: () => Promise<void>, count?: number, placement?: 'end' | 'next') => Promise<boolean | PromptAgentGenerationResult> | void;
  onGenerationInterrupted?: () => void;
  tagAssistEnabled: boolean;
  splitPromptFields?: boolean;
  /** 实验室「分类编辑」：助手按外貌、服饰等栏位读取和写入。 */
  promptClassificationEnabled?: boolean;
  /** 角色库（含自定义角色），用于输入框 @ 引用；只读资料，不改动任何链。 */
  characters?: PromptChain[];
}

type ToolProgress = { id: string; name: string; state: 'running' | 'done' | 'error' | 'interrupted'; args?: unknown; result?: unknown };
type PanelMessage = { id: string; role: 'user' | 'agent' | 'error'; text: string; thinking?: string; tools?: ToolProgress[]; model?: string; provider?: string; usage?: PromptAgentUsage; visionUsage?: PromptAgentVisionUsage[]; stopReason?: string; detail?: string; timestamp?: number; resumable?: boolean; promptChange?: AgentPromptChange; characterReferences?: AgentCharacterReference[] };
// 限额、截断、超时与服务中断后可直接接续；用户主动停止、鉴权或额度失败不提供。
const RESUMABLE_STOPS = new Set(['turn_limit', 'output_limit', 'output_truncated', 'stalled', 'model_idle', 'model_timeout', 'timeout', 'truncated', 'aborted']);
const resumableStop = (status?: string, stopReason?: string) => status === 'interrupted' || RESUMABLE_STOPS.has(String(stopReason));
const toolLabels: Record<string, string> = {
  request_user_input: '向你提问',
  request_local_image_folder_access: '确认本地目录权限', list_local_images: '浏览本地图片', show_local_image: '展示本地图片', inspect_local_image: '观察本地图片', save_project_image_to_folder: '保存图片到电脑', copy_local_image: '复制本地图片',
  get_local_time: '查询本机时间与时区', get_agent_capabilities: '查询实际可用能力', enable_tool_group: '查询工具分组', show_project_image: '展示项目图片', inspect_project_image: '观察项目图片',
  search_novelai_docs: '检索 NovelAI 官方知识', read_novelai_doc: '读取 NovelAI 官方知识',
  web_search: '联网搜索', read_web_page: '读取网页',
  get_lab_state: '读取实验室', search_tags: '搜索 Tag', search_character_catalog: '搜索角色 Tag', search_vibes: '搜索氛围参考', search_character_references: '搜索精准参考',
  update_prompts: '修改全局提示词', set_prompt_modules: '整理提示词模块', set_characters: '设置角色专属提示词',
  set_generation_params: '调整参数', set_vibes: '设置氛围参考', set_character_references: '设置精准参考', request_generation: '准备生图',
  get_project_overview: '读取项目概况', search_project_library: '搜索项目资料', get_chain: '读取完整资料', list_generation_history: '读取生成历史',
  inspect_generation_image: '查看历史原图', reuse_generation_history: '复用历史生成配置', create_chain: '新建资料', update_chain: '更新资料',
  create_inspiration: '保存收藏', update_inspiration: '更新收藏', list_vibe_groups: '读取氛围参考组合', create_character_reference_from_history: '保存精准参考图', create_vibe_from_history: '从历史创建氛围参考', import_aitag_image: '导入 AITag 图片',
  request_delete_project_item: '准备移除', request_clear_history: '准备移入回收站', request_cleanup_history: '准备整理旧历史',
  list_history_recycle_bin: '读取历史回收站', get_history_recycle_bin_item: '读取回收站详情', read_history_operation_result: '续读历史回执', request_restore_history: '恢复回收站历史', request_purge_history: '准备永久删除回收站历史',
  search_aitag: '搜索 AITag', get_aitag_work: '读取 AITag 作品',
  update_vibe: '更新氛围参考', update_character_reference: '更新精准参考', save_vibe_group: '保存氛围参考组合', request_vibe_encoding: '准备氛围参考编码',
  get_project_settings: '读取项目设置', set_anlas_budget: '设置 Anlas 预算', set_cloud_queue: '设置拼车队列',
  update_tag_dictionary: '更新 Tag 词库', manage_aitag: '管理 AITag', set_client_preferences: '调整界面偏好', navigate_view: '切换页面', set_chain_cover_from_history: '设置风格串封面',
  run_image_postprocess: '图片后处理（导演工具/放大/增强）',
  manage_comic_studio: '管理漫画工坊',
  query_creation_footprint: '读取创作足迹与统计',
  browse_external_galleries: '浏览外部素材站',
  manage_content_roll: '管理一键内容 Roll 与词库关联',
  manage_artists_and_roll: '管理画师库与 Roll 串',
  manage_history_actions: '管理生成历史详情与状态',
  manage_chains_and_inspirations: '风格串/角色/收藏高级管理',
  manage_reference_assets: 'Vibe 与精准参考高级管理',
  manage_sillytavern_sync: '管理酒馆同步',
  manage_appearance_and_presets: '管理外观预设与 AI 整理',
  manage_system_maintenance: '系统维护与脱敏 Key 池',
  // 仅供旧会话回执显示，运行时不再提供此工具。
  manage_artist_favorite: '管理画师收藏',
};

/** 候选里高亮输入片段，保持和代码补全一致的即时定位；英文会忽略空格匹配 hutao → hu tao。 */
const mentionHighlight = (text: string, query: string): React.ReactNode => {
  const needle = query.trim();
  if (!needle) return text;
  const wrap = (start: number, end: number) => <>{text.slice(0, start)}<mark className="rounded bg-transparent font-black text-indigo-600 dark:text-indigo-300">{text.slice(start, end)}</mark>{text.slice(end)}</>;
  const direct = text.toLowerCase().indexOf(needle.toLowerCase());
  if (direct >= 0) return wrap(direct, direct + needle.length);
  const squashedQuery = needle.replace(/\s+/g, '').toLowerCase();
  if (!squashedQuery) return text;
  const indexes: number[] = [];
  let squashed = '';
  for (let index = 0; index < text.length; index += 1) {
    if (!/\s/.test(text[index])) { indexes.push(index); squashed += text[index].toLowerCase(); }
  }
  const position = squashed.indexOf(squashedQuery);
  return position < 0 ? text : wrap(indexes[position], indexes[position + squashedQuery.length - 1] + 1);
};

const renderInlineMarkdown = (value: string, keyPrefix: string): React.ReactNode[] => {
  const parts = value.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g);
  return parts.filter(Boolean).map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={key} className="appearance-group rounded bg-gray-100 px-1 py-0.5 text-[.92em] dark:bg-gray-800">{part.slice(1, -1)}</code>;
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={key}>{part.slice(2, -2)}</strong>;
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (link) return <a key={key} href={link[2]} target="_blank" rel="noreferrer" className="font-bold text-indigo-600 underline dark:text-indigo-300">{link[1]}</a>;
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
};

const AgentContentCard: React.FC<{ title: string; content: string; code?: boolean }> = ({ title, content, code }) => {
  useLanguage();
  const [expanded, setExpanded] = useState(content.length < 360);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };
  return <section className="appearance-group my-2 overflow-hidden rounded-xl border border-gray-200 bg-gray-50/80 dark:border-gray-700 dark:bg-gray-950/70">
    <header className="flex min-h-10 items-center gap-2 border-b border-gray-200 px-3 dark:border-gray-800">
      <span className="min-w-0 flex-1 truncate text-meta font-bold text-gray-600 dark:text-gray-300">{title}</span>
      <button type="button" onClick={() => setExpanded(value => !value)} className="flex h-8 items-center gap-1 rounded-lg px-2 text-micro font-bold text-gray-500 hover:bg-gray-200/70 dark:hover:bg-gray-800"><ChevronDown className={`h-3.5 w-3.5 transition ${expanded ? 'rotate-180' : ''}`} />{expanded ? t("收起") : t("展开")}</button>
      <button type="button" onClick={() => void copy()} className="flex h-8 items-center gap-1 rounded-lg px-2 text-micro font-bold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? t("已复制") : t("复制")}</button>
    </header>
    {expanded && <div className={`max-h-80 overflow-auto whitespace-pre-wrap break-words px-3 py-2 text-xs leading-5 ${code ? 'font-mono' : ''}`}>{content}</div>}
    {!expanded && <div className="truncate px-3 py-2 text-xs text-gray-400">{content}</div>}
  </section>;
};

const AgentMarkdown: React.FC<{ text: string }> = React.memo(({ text }) => {
  const [expanded, setExpanded] = useState(() => text.length < 4_000);
  if (!expanded) {
    return <div className="space-y-2">
      <div className="line-clamp-4 whitespace-pre-wrap text-gray-600 dark:text-gray-300">{text.slice(0, 520)}</div>
      <button type="button" onClick={() => setExpanded(true)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-50 px-2.5 text-meta font-bold text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900/60"><Expand className="h-3.5 w-3.5" />{t("展开完整长回答")}</button>
    </div>;
  }
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const output: React.ReactNode[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = line.trim().match(/^(`{3,}|~{3,})([^`]*)$/);
    if (fence) {
      const language = fence[2].trim();
      const isPrompt = language.toLowerCase() === 'prompt';
      const isText = !language || /^(text|plaintext)$/i.test(language);
      const closingFence = new RegExp(`^${fence[1][0]}{${fence[1].length},}\\s*$`);
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !closingFence.test(lines[index].trim())) { codeLines.push(lines[index]); index += 1; }
      output.push(<AgentContentCard key={`code-${index}`} title={isPrompt ? t("提示词") : isText ? t("文本") : t("代码 · {0}", [language])} content={codeLines.join('\n')} code={!isPrompt && !isText} />);
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) { output.push(<div key={index} className="mt-2 font-black first:mt-0">{renderInlineMarkdown(heading[2], `h-${index}`)}</div>); continue; }
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    if (bullet) { output.push(<div key={index} className="flex gap-2"><span aria-hidden="true">•</span><span>{renderInlineMarkdown(bullet[1], `b-${index}`)}</span></div>); continue; }
    const ordered = line.match(/^\s*(\d+)\.\s+(.+)$/);
    if (ordered) { output.push(<div key={index} className="flex gap-2"><span className="shrink-0">{ordered[1]}.</span><span>{renderInlineMarkdown(ordered[2], `o-${index}`)}</span></div>); continue; }
    output.push(line ? <div key={index}>{renderInlineMarkdown(line, `p-${index}`)}</div> : <div key={index} className="h-2" />);
  }
  return <>{output}</>;
});

/** 用户消息：附件正文折叠成一行，只有自己的话平铺显示。 */
const UserMessageText: React.FC<{ text: string }> = ({ text }) => {
  const segments = splitAgentAttachmentSegments(text);
  if (segments.length <= 1 && segments[0]?.type !== 'attachment') return <>{text}</>;
  return <div className="space-y-1.5">{segments.map((segment, index) => segment.type === 'text'
    ? <p key={index}>{segment.text}</p>
    : <details key={index} className="appearance-group rounded-lg bg-gray-200/60 px-2 py-1 dark:bg-gray-700/40">
      <summary className="cursor-pointer select-none text-micro text-gray-600 dark:text-gray-300">{t('附件 {0} · {1} 字符', [segment.name, segment.size])}</summary>
      <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all text-micro leading-5 text-gray-600 dark:text-gray-300">{segment.text}</pre>
    </details>)}</div>;
};

const AgentUsageDetails: React.FC<{ message: PanelMessage }> = ({ message }) => <div aria-label={t("回答用量")} className="min-w-0">
  <div className="max-w-full break-words px-2 py-1 text-micro leading-5">
    {message.model}{typeof message.usage?.totalTokens === 'number' ? ` · ${message.usage.totalTokens.toLocaleString(getLanguage())} tokens` : ''}
    {message.stopReason && message.stopReason !== 'stop' ? ` · ${message.stopReason}` : ''}
    {message.visionUsage?.map((item, index) => <div key={index}>{t("历史视觉用量：{0} · {1} 图{2}", [item.model, item.imageCount, typeof item.usage?.totalTokens === 'number' ? ` · ${item.usage.totalTokens.toLocaleString(getLanguage())} tokens` : ''])}</div>)}
  </div>
</div>;

const AgentMessageList = React.memo(({
  messages,
  visibleMessageCount,
  running,
  copiedMessageId,
  displayPreferences,
  onCopy,
  onEdit,
  onRetry,
  onResume,
  onPromptChange,
  onMediaReady,
}: {
  messages: PanelMessage[];
  visibleMessageCount: number;
  running: boolean;
  copiedMessageId: string;
  displayPreferences: AgentDisplayPreferences;
  onCopy: (message: PanelMessage) => void;
  onEdit: (message: PanelMessage) => void;
  onRetry: () => void;
  onResume: () => void;
  onPromptChange: (change: AgentPromptChange, direction: 'apply' | 'undo' | 'redo' | 'save') => Promise<void>;
  onMediaReady: () => void;
}) => {
  const visibleMessages = messages.slice(-visibleMessageCount);
  return <>
    {visibleMessages.map((message, index) => <article key={message.id} className={`group min-w-0 text-sm leading-7 text-gray-800 [overflow-wrap:anywhere] dark:text-gray-100 ${message.role === 'user' ? 'ml-auto flex max-w-[90%] flex-col items-end' : ''}`}>
      <div className={message.role === 'user' ? 'appearance-group w-fit max-w-full whitespace-pre-wrap rounded-2xl bg-gray-100 px-4 py-2.5 dark:bg-gray-800' : message.role === 'error' ? 'whitespace-pre-wrap rounded-xl bg-red-50 px-3 py-2 text-red-600 dark:bg-red-950/40 dark:text-red-300' : 'min-w-0'}>
      {!!message.thinking && <AgentDisclosure title={t("思考过程")} label={t("思考过程")} defaultExpanded={displayPreferences.thinkingExpanded}><AgentLiveOutput text={message.thinking} live={running && index === visibleMessages.length - 1} label={t("思考输出")} className="max-h-64 overflow-y-auto whitespace-pre-wrap text-xs leading-6 text-gray-500 dark:text-gray-400" /></AgentDisclosure>}
      {!!message.tools?.length && <AgentDisclosure title={t("工具活动 · {0} 项{1}", [message.tools.length, message.tools.some(tool => tool.state === 'error' || tool.state === 'interrupted') ? t(' · 有未完成项') : message.tools.some(tool => tool.state === 'running') ? t(' · 处理中') : ''])} label={t("工具活动")} defaultExpanded={displayPreferences.toolsExpanded} error={message.tools.some(tool => tool.state === 'error' || tool.state === 'interrupted')}>
        <div className="space-y-1">{message.tools.map(tool => <details key={tool.id} className={`text-xs leading-6 ${tool.state === 'error' || tool.state === 'interrupted' ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}><summary className="cursor-pointer"><span className={tool.state === 'running' ? 'animate-pulse' : ''}>{tool.state === 'running' ? t("处理中") : tool.state === 'error' ? t("失败") : tool.state === 'interrupted' ? t("未完成") : t("完成")} · {t(toolLabels[tool.name] || tool.name)}</span></summary><AgentLiveOutput as="pre" text={JSON.stringify({ input: tool.args, output: tool.result }, null, 2).slice(0, 4000)} live={running && index === visibleMessages.length - 1} label={t("工具回执")} className="appearance-group my-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-gray-50 p-2 text-micro leading-5 dark:bg-gray-900" /></details>)}</div>
      </AgentDisclosure>}
      {message.role === 'agent' ? <AgentMarkdown text={message.text || (running && index === visibleMessages.length - 1 && !message.tools?.length && !message.thinking ? t("正在思考…") : '')} /> : message.role === 'user' ? <UserMessageText text={message.text} /> : message.text}
      {message.role === 'user' && !!message.characterReferences?.length && <div className="mt-1 flex max-w-full flex-wrap justify-end gap-1">{message.characterReferences.map(reference => <span key={`${reference.source}:${reference.tag || reference.name}`} title={reference.tag || reference.name} className="max-w-48 truncate rounded-full bg-gray-200/70 px-2 py-0.5 text-micro text-gray-600 dark:bg-gray-700/50 dark:text-gray-300">@{reference.name}</span>)}</div>}
      {message.tools?.filter(tool => tool.name === 'request_user_input').map(tool => <AgentQuestionHistory key={tool.id} args={tool.args} result={tool.result} />)}
      {message.promptChange && <AgentPromptChangeCard change={message.promptChange} disabled={running} onAction={direction => onPromptChange(message.promptChange!, direction)} />}
      {message.tools?.flatMap(tool => extractAgentMedia(tool.result)).filter((image, index, list) => list.findIndex(item => item.path === image.path) === index).slice(0, 4).map(image => <AgentProjectImage key={image.path} image={image} onReady={onMediaReady} />)}
      {message.role === 'error' && message.detail && <details className="mt-2 text-xs font-normal"><summary className="cursor-pointer select-none opacity-80">{t('原始错误')}</summary><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-white/60 p-2 text-micro leading-5 dark:bg-black/20">{message.detail}</pre></details>}
      </div>
      {Boolean(message.text || message.model || message.usage || message.visionUsage?.length) && <div className="mt-1 flex min-w-0 items-center gap-0.5 text-xs text-gray-400">
        {message.role === 'error' && message.resumable && index === visibleMessages.length - 1 && !running && <button type="button" onClick={onResume} className="mr-1 inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-50 px-2.5 text-meta font-bold text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900/60"><Play className="h-3.5 w-3.5" />{t('继续处理')}</button>}
        {!!message.text && <button type="button" onClick={() => onCopy(message)} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800" title={copiedMessageId === message.id ? t("已复制") : t("复制")} aria-label={copiedMessageId === message.id ? t("已复制") : t("复制")}>{copiedMessageId === message.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</button>}
        {message.role === 'user' && !running && <button type="button" onClick={() => onEdit(message)} aria-label={t("编辑重发")} title={t("编辑重发")} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"><Pencil className="h-3.5 w-3.5" /></button>}
        {message.role === 'agent' && index === visibleMessages.length - 1 && !running && <button type="button" onClick={onRetry} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800" title={t("重新回答；已完成的资料修改不会撤回")} aria-label={t("重新生成")}><RotateCcw className="h-3.5 w-3.5" /></button>}
        {message.role === 'agent' && Boolean(message.model || message.usage || message.visionUsage?.length) && <AgentUsageDetails message={message} />}
      </div>}
    </article>)}
  </>;
}, (previous, next) => previous.messages === next.messages
  && previous.visibleMessageCount === next.visibleMessageCount
  && previous.running === next.running
  && previous.copiedMessageId === next.copiedMessageId
  && previous.displayPreferences === next.displayPreferences);

export const PromptAgentPanel: React.FC<PromptAgentPanelProps> = props => {
  useLanguage();
  const displayPreferences = useAgentDisplayPreferences();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<PanelMessage[]>([]);
  const [streamRunning, setRunning] = useState(false);
  const [taskSnapshot, setTaskSnapshot] = useState<PromptAgentTask>({});
  const running = streamRunning || isAgentTaskRunning(taskSnapshot.status);
  const [sessions, setSessions] = useState<PromptAgentSession[]>([]);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsLoadError, setSessionsLoadError] = useState('');
  const [activeSessionId, setActiveSessionId] = useState('');
  const [models, setModels] = useState<PromptAgentModel[]>([]);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [runtimeWarning, setRuntimeWarning] = useState('');
  useAgentRuntimeRecheck(config => setRuntimeWarning(agentRuntimeWarning(config)), props.open, Boolean(runtimeWarning));
  const [attachmentError, setAttachmentError] = useState('');
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const attachmentLoadingRef = useRef(false);
  const [showSessions, setShowSessions] = useState(false);
  const [showModelMenu, setShowModelMenu] = useState(false);
  const [modelChanging, setModelChanging] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const changeModelMenu = useCallback((open: boolean) => { setShowModelMenu(open); if (open) setShowMoreMenu(false); }, []);
  const [busySessionAction, setBusySessionAction] = useState(false);
  const [pendingAgentMode, setPendingAgentMode] = useState<PromptAgentMode>('default');
  const [agentModeSaving, setAgentModeSaving] = useState(false);
  const agentModeSavingRef = useRef(false);
  const [editingSessionId, setEditingSessionId] = useState('');
  const [sessionMenuId, setSessionMenuId] = useState('');
  const [editingTitle, setEditingTitle] = useState('');
  const [editingMessageId, setEditingMessageId] = useState('');
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashActive, setSlashActive] = useState(0);
  const [slashNotice, setSlashNotice] = useState('');
  const [composing, setComposing] = useState(false);
  const commandListId = useId();
  const [sessionSearch, setSessionSearch] = useState('');
  const [copiedMessageId, setCopiedMessageId] = useState('');
  const [exportingLog, setExportingLog] = useState(false);
  const [logExportError, setLogExportError] = useState('');
  const [compactRequestPending, setCompacting] = useState(false);
  const [autoCompacting, setAutoCompacting] = useState(false);
  const compacting = compactRequestPending || autoCompacting;
  const [compactionNotice, setCompactionNotice] = useState<{ text: string; error?: boolean } | null>(null);
  useEffect(() => { setCompactionNotice(null); setAutoCompacting(false); setSlashNotice(''); }, [activeSessionId]);
  useEffect(() => { if (!slashNotice) return; const timer = window.setTimeout(() => setSlashNotice(''), 2400); return () => window.clearTimeout(timer); }, [slashNotice]);
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [characterReferences, setCharacterReferences] = useState<AgentCharacterReference[]>([]);
  const [runtimeMaxCharacters, setRuntimeMaxCharacters] = useState<number | null>(null);
  const activeView = React.useSyncExternalStore(subscribeAgentView, getAgentActiveView);
  const [comicSnapshot, setComicSnapshot] = useState(getComicAgentSnapshot);
  useEffect(() => {
    const sync = () => {
      const next = getComicAgentSnapshot();
      setComicSnapshot(prev => prev && next && prev.bookId === next.bookId && prev.pageId === next.pageId
        && prev.colorPreference === next.colorPreference && prev.v5Model === next.v5Model && prev.explicitPanelId === next.explicitPanelId
        && prev.hasPageImage === next.hasPageImage && prev.hasStoryboard === next.hasStoryboard
        && prev.panelCount === next.panelCount
        && prev.panels.every((panel, i) => panel.id === next.panels[i]?.id && panel.hasImage === next.panels[i]?.hasImage)
        ? prev : next);
    };
    sync();
    return subscribeComicAgentSnapshot(sync);
  }, []);
  const comicBookId = activeView === 'comic' ? comicSnapshot?.bookId || '' : null;
  const currentNaiModelId = activeView === 'comic'
    ? (comicSnapshot?.v5Model || 'nai-diffusion-5-full')
    : props.draft.params.model;
  const referenceLimit = Math.max(1, runtimeMaxCharacters ?? getNaiModelInfo(currentNaiModelId).maxCharacters);
  const [referenceLimitNotice, setReferenceLimitNotice] = useState('');
  const [mention, setMention] = useState<AgentCharacterMentionQuery | null>(null);
  const [mentionOptions, setMentionOptions] = useState<AgentCharacterMentionOption[]>([]);
  const [mentionActive, setMentionActive] = useState(0);
  const [mentionLoading, setMentionLoading] = useState(false);
  const mentionSeqRef = useRef(0);
  const catalogEntriesRef = useRef<Promise<CharacterDictionaryEntry[]> | null>(null);
  const mentionListId = useId();
  const justChoseMentionRef = useRef(false);
  useEffect(() => {
    let disposed = false;
    void getNaiRuntimeConfig().then(config => {
      if (!disposed) setRuntimeMaxCharacters(getRuntimeNaiModelInfo(currentNaiModelId, config).maxCharacters);
    }).catch(() => { /* 官方能力不可用时沿用静态模型表。 */ });
    return () => { disposed = true; };
  }, [currentNaiModelId]);
  useEffect(() => {
    if (!mention) { setMentionOptions([]); setMentionLoading(false); return; }
    const query = mention.query.trim();
    const custom = matchCustomCharacters(props.characters || [], query, 6);
    setMentionOptions(custom); setMentionActive(0);
    if (!query) { setMentionLoading(false); return; }
    const seq = ++mentionSeqRef.current;
    setMentionLoading(true);
    const timer = window.setTimeout(() => {
      void searchCharacterDictionary(query, 6).then(async entries => {
        if (seq !== mentionSeqRef.current) return;
        let catalog = entries;
        // 词库索引按空格分词，英文无空格写法（hutao）补一次去空白比对；中文仍走索引。
        if (catalog.length < 3 && /^[a-z0-9\s_]+$/i.test(query)) {
          try {
            catalogEntriesRef.current ||= getCharacterDictionaryEntries();
            const all = await catalogEntriesRef.current;
            if (seq !== mentionSeqRef.current) return;
            const loose = matchLooseCatalogEntries(all, query, 6);
            if (loose.length) catalog = [...entries, ...loose.filter(entry => !entries.some(item => item.name === entry.name))];
          } catch { /* 宽松匹配失败时保留原结果。 */ }
        }
        setMentionOptions(mergeCharacterMentionOptions(custom, matchCatalogCharacters(props.characters || [], catalog, 6), 8));
      }).catch(() => { /* 词库未就绪时保留自定义角色候选，不影响继续输入。 */ })
        .finally(() => { if (seq === mentionSeqRef.current) setMentionLoading(false); });
    }, 150);
    return () => { window.clearTimeout(timer); };
  }, [mention, props.characters]);
  const [followingBottom, setFollowingBottom] = useState(true);
  const [visibleMessageCount, setVisibleMessageCount] = useState(60);
  const [hasOpened, setHasOpened] = useState(false);
  // 首次挂载先以收起态绘制一帧，下一帧切入 visualOpen=true，确保首次打开与后续开关都有完整侧栏滑入/滑出动效。
  const [visualOpen, setVisualOpen] = useState(() => Boolean(props.open && document.documentElement.dataset.motion === 'off'));
  const prevVisualOpenRef = useRef(visualOpen);
  const [panelWidth, setPanelWidth] = useState(() => Math.min(680, Math.max(420, Number(localStorage.getItem('nai_agent_panel_width')) || 520)));
  const [mobileHeight, setMobileHeight] = useState(() => Math.min(92, Math.max(25, Number(localStorage.getItem('nai_agent_mobile_height')) || 68)));
  // 电脑端停靠助手与工作区并排、不是模态窗口，不能抢其他窗口的 Esc 与焦点循环；手机底部面板仍是模态。
  const [docked, setDocked] = useState(() => window.innerWidth >= 1024);
  useEffect(() => {
    const update = () => setDocked(window.innerWidth >= 1024);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const currentAssistantIdRef = useRef('');
  const responseStartedRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const earlierMessageScrollRef = useRef<{ height: number; top: number } | null>(null);
  const followBottomRef = useRef(true);
  const forceBottomAfterLoadRef = useRef(false);
  const loadedSessionIdRef = useRef('');
  // 会话历史加载的代际计数：丢弃切换会话后晚到的旧响应
  const sessionLoadSeqRef = useRef(0);
  // 初始化失败提示：吞掉错误会让面板永远停在"正在加载对话"且无重试入口
  const [sessionInitError, setSessionInitError] = useState('');
  const panelRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const pendingPanelWidthRef = useRef(panelWidth);
  const pendingMobileHeightRef = useRef(mobileHeight);
  const desktopResizeCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    desktopResizeCleanupRef.current?.();
  }, []);
  const messageActionsRef = useRef({
    loadEarlier: () => {},
    copy: (_message: PanelMessage) => {},
    edit: (_message: PanelMessage) => {},
    retry: () => {},
    resume: () => {},
    promptChange: async (_change: AgentPromptChange, _direction: 'apply' | 'undo' | 'redo' | 'save') => {},
  });
  const confirmAction = useConfirmDialog();
  const taskCursorRef = useRef({ runId: '', cursor: 0, events: [] as PromptAgentEvent[] });
  const answeredQuestionsRef = useRef(new Set<string>());
  const questionDraftsRef = useRef(new Map<string, AgentQuestionDraft>());
  const questionSessionRef = useRef(activeSessionId);
  questionSessionRef.current = activeSessionId;
  const questionKey = (request: AgentQuestionRequest) => `${request.runId}:${request.requestId}`;
  const acceptTaskQuestions = (task: PromptAgentTask) => {
    const pendingQuestions = task.pendingQuestions?.filter(request => !answeredQuestionsRef.current.has(questionKey(request)));
    return { ...task, pendingQuestions, status: task.status === 'waiting_user_input' && task.pendingQuestions?.length && !pendingQuestions?.length ? 'running' : task.status };
  };
  const [pageRead, setPageRead] = useState<{ title: string; capturedAt: number } | null>(() => ({ title: getAgentViewLabel(getAgentActiveView()), capturedAt: Date.now() }));
  const currentDraftRef = useRef(props.draft);
  currentDraftRef.current = props.draft;
  const currentPropsRef = useRef(props);
  currentPropsRef.current = props;
  const promptChangeReceipts = useRef(new Map<string, AgentPromptChange>());
  const promptChangeSaveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const withPromptReceipt = (message: PanelMessage, fromServer = false) => {
    const receipt = message.promptChange && promptChangeReceipts.current.get(message.promptChange.id);
    if (!receipt) return message;
    if (fromServer && !receipt.savePending && message.promptChange?.status === receipt.status && JSON.stringify(message.promptChange.appliedChanges) === JSON.stringify(receipt.appliedChanges)) {
      promptChangeReceipts.current.delete(receipt.id);
      return message;
    }
    return { ...message, promptChange: receipt };
  };
  const savePromptChange = async (change: AgentPromptChange & { beforeVersionId?: string; rawAfter?: PromptAgentDraft; selectedAfter?: PromptAgentDraft }, sessionId: string) => {
    const pending = { ...change, savePending: true };
    promptChangeReceipts.current.set(change.id, pending);
    setMessages(previous => previous.map(message => withPromptReceipt(message)));
    try {
      const saving = promptChangeSaveQueue.current.catch(() => {}).then(() => promptAgentService.updateSession(sessionId, { promptChange: { id: change.id, status: change.status, appliedChanges: change.appliedChanges, ...(change.beforeVersionId ? { beforeVersionId: change.beforeVersionId, rawAfter: change.rawAfter, selectedAfter: change.selectedAfter } : {}) } }));
      promptChangeSaveQueue.current = saving;
      await saving;
      const saved = { ...change, savePending: false };
      if (promptChangeReceipts.current.get(change.id) === pending) {
        promptChangeReceipts.current.set(change.id, saved);
        setMessages(previous => previous.map(message => message.promptChange?.id === change.id ? { ...message, promptChange: saved } : message));
      }
    } catch { throw new Error('提示词操作已完成，但修改记录保存失败，请重试保存记录'); }
  };
  const recordPromptApplication = (change: AgentPromptChange, sessionId: string) => (before: PromptAgentDraft, after: PromptAgentDraft, application?: AgentPromptApplication) => {
    const applied = createAppliedAgentPromptChange(change, before, after, application?.selectedAfter);
    if (!applied.appliedChanges?.length) return;
    void savePromptChange({ ...applied, ...(application?.beforeVersionId ? { beforeVersionId: application.beforeVersionId, rawAfter: after, selectedAfter: application.selectedAfter } : {}) }, sessionId).catch(error => setMessages(previous => [...previous, { id: createUuid(), role: 'error', text: error.message }]));
  };
  const saveBeforePromptApplication = (sessionId: string, reason: 'before_apply' | 'before_restore', changeId?: string): AgentPromptBeforeApply => async (before, after) => {
    const saved = await promptAgentService.savePromptVersion(sessionId, { draft: before, afterDraft: after, source: 'page', reason, ...(changeId ? { changeId } : {}) });
    return { versionId: saved.versionId, finish: actual => promptAgentService.finishPromptVersion(sessionId, saved.versionId, actual) };
  };
  const generationInterruptRef = useRef<(() => void) | undefined>(undefined);
  const interruptGeneration = () => (generationInterruptRef.current || currentPropsRef.current.onGenerationInterrupted)?.();
  useEffect(() => {
    if (!props.open) return;
    const refresh = () => { setPageRead({ title: getAgentViewLabel(getAgentActiveView()), capturedAt: Date.now() }); };
    const stopView = subscribeAgentView(refresh);
    window.addEventListener('nai-workspace-changed', refresh);
    refresh();
    return () => { stopView(); window.removeEventListener('nai-workspace-changed', refresh); };
  }, [props.open]);
  const uiActiveRef = useRef(props.open);
  const currentKeyRef = useRef(props.apiKey);
  currentKeyRef.current = props.apiKey;
  useEffect(() => { uiActiveRef.current = props.open; return () => { uiActiveRef.current = false; }; }, [props.open]);
  const composerSessionRef = useRef('');
  const composerRestoringRef = useRef(false);
  const composerReferences = useRef(new Map<string, AgentCharacterReference[]>());
  useEffect(() => {
    if (composerSessionRef.current === activeSessionId) return;
    composerSessionRef.current = activeSessionId; composerRestoringRef.current = true;
    const saved = promptAgentCoordinator.loadComposer(activeSessionId);
    setInput(saved.text); setAttachments(saved.attachments); setAttachmentError(''); setEditingMessageId('');
    setCharacterReferences(composerReferences.current.get(activeSessionId) || []); setMention(null); setReferenceLimitNotice('');
  }, [activeSessionId]);
  useEffect(() => {
    if (composerRestoringRef.current) { composerRestoringRef.current = false; return; }
    if (composerSessionRef.current !== activeSessionId) return;
    promptAgentCoordinator.saveComposer(activeSessionId, input, attachments);
    if (characterReferences.length) composerReferences.current.set(activeSessionId, characterReferences);
    else composerReferences.current.delete(activeSessionId);
  }, [activeSessionId, input, attachments, characterReferences]);
  const closePanel = () => {
    props.onClose();
  };
  const requestClose = useMobileHistoryLayer(props.open, closePanel, 'prompt-agent');

  useEffect(() => {
    if (props.open) { setHasOpened(true); preloadTagDictionary(); }
    localStorage.removeItem('nai_agent_fullscreen');
  }, [props.open]);

  useEffect(() => {
    const motionOff = document.documentElement.dataset.motion === 'off'
      || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (!props.open) {
      setVisualOpen(false);
      return;
    }
    if (motionOff) {
      setVisualOpen(true);
      return;
    }
    let frame2 = 0;
    const frame1 = window.requestAnimationFrame(() => {
      frame2 = window.requestAnimationFrame(() => setVisualOpen(true));
    });
    return () => {
      window.cancelAnimationFrame(frame1);
      if (frame2) window.cancelAnimationFrame(frame2);
    };
  }, [props.open]);

  useLayoutEffect(() => {
    const textarea = inputRef.current;
    if (!textarea) return;
    // Keep the composer naturally sized for normal multi-line instructions.
    // Only exceptionally long pasted text gets its own scroll area, so it
    // cannot hide the conversation and send controls.
    textarea.style.height = 'auto';
    const maxHeight = Math.max(176, Math.floor(window.innerHeight * 0.42));
    const nextHeight = Math.min(textarea.scrollHeight, maxHeight);
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [input, props.open]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--agent-panel-width', `${panelWidth}px`);
    const changed = prevVisualOpenRef.current !== visualOpen;
    prevVisualOpenRef.current = visualOpen;
    if (changed && window.innerWidth >= 1024) beginSidebarTransition(280);
    // Multiple editors can stay mounted at once. A closed panel must not clear
    // the docking class owned by the currently visible panel.
    if (!visualOpen) return;
    root.classList.add('agent-panel-docked');
    return () => root.classList.remove('agent-panel-docked');
  }, [visualOpen, panelWidth]);

  const startDesktopResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (window.innerWidth < 1024) return;
    event.preventDefault();
    desktopResizeCleanupRef.current?.();
    const startX = event.clientX;
    const startWidth = panelWidth;
    document.documentElement.dataset.agentResizing = 'true';
    panelRef.current?.style.setProperty('transition', 'none');
    const move = (moveEvent: PointerEvent) => {
      const next = Math.min(680, Math.max(420, startWidth + startX - moveEvent.clientX));
      pendingPanelWidthRef.current = next;
      document.documentElement.style.setProperty('--agent-panel-width', `${next}px`);
      panelRef.current?.style.setProperty('--agent-width', `${next}px`);
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      delete document.documentElement.dataset.agentResizing;
      panelRef.current?.style.removeProperty('transition');
      if (desktopResizeCleanupRef.current === cleanup) desktopResizeCleanupRef.current = null;
    };
    const stop = () => {
      cleanup();
      const next = pendingPanelWidthRef.current;
      setPanelWidth(next);
      localStorage.setItem('nai_agent_panel_width', String(Math.round(next)));
    };
    desktopResizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop, { once: true });
    window.addEventListener('pointercancel', stop, { once: true });
  };

  const startMobileResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (window.innerWidth >= 1024) return;
    event.preventDefault();
    // 触屏拖动离开把手后仍由它接收事件，系统手势接管时会收到 pointercancel 并收尾。
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* 合成事件或已释放的指针无需捕获 */ }
    const startY = event.clientY;
    const startPixels = window.innerHeight * mobileHeight / 100;
    panelRef.current?.style.setProperty('transition', 'none');
    const move = (moveEvent: PointerEvent) => {
      const nextPixels = startPixels + startY - moveEvent.clientY;
      const next = Math.min(92, Math.max(25, nextPixels / window.innerHeight * 100));
      pendingMobileHeightRef.current = next;
      panelRef.current?.style.setProperty('--agent-mobile-height', `${next}dvh`);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      const next = pendingMobileHeightRef.current;
      setMobileHeight(next);
      localStorage.setItem('nai_agent_mobile_height', String(Math.round(next)));
      panelRef.current?.style.removeProperty('transition');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop, { once: true });
    window.addEventListener('pointercancel', stop, { once: true });
  };

  const choosePanelWidth = (width: number) => {
    const next = Math.min(680, Math.max(420, width));
    setPanelWidth(next);
    localStorage.setItem('nai_agent_panel_width', String(next));
  };

  const [routedBookId, setRoutedBookId] = useState<string | null>(null);
  const previousSessionId = useRef('');
  const activeSession = sessions.find(item => item.id === activeSessionId);
  const loadingTask = activeSession?.running && loadedSessionIdRef.current !== activeSessionId;
  const routeBusy = running || loadingTask || compacting || modelChanging || attachmentBusy || agentModeSaving || busySessionAction || composing;
  const switchingWorkspace = comicBookId !== routedBookId && !routeBusy;
  const selectSession = (session: PromptAgentSession) => {
    promptAgentCoordinator.selectSession(session);
    if (session.id !== activeSessionId) {
      taskCursorRef.current = { runId: '', cursor: 0, events: [] };
      setTaskSnapshot({});
    }
    setActiveSessionId(session.id);
    setPendingAgentMode(session.agentMode || 'default');
    setRoutedBookId(comicBookId);
    if (comicBookId) rememberComicSession(comicBookId, session);
  };

  const refreshSessions = async () => {
    if (!sessionsLoaded) setSessionsLoading(true);
    let listLoaded = false;
    try {
      const listed = await promptAgentService.listSessions();
      listLoaded = true;
      setSessions(listed);
      setSessionsLoaded(true);
      setSessionsLoadError('');
      setSessionsLoading(false);
      // 漫画工坊首次打开要先查找本作品的对话，避免先创建一条空的普通对话。
      if (!promptAgentCoordinator.selectedSessionId() && getAgentActiveView() === 'comic') return;
      const items = await promptAgentCoordinator.ensureSession(listed, pendingAgentMode);
      setSessions(items);
      setActiveSessionId(promptAgentCoordinator.selectedSessionId());
    } catch (error) {
      if (!listLoaded) setSessionsLoadError('无法连接助手服务，请确认本地服务正在运行');
      throw error;
    } finally {
      setSessionsLoading(false);
    }
  };

  // 只在跨工作区或换作品时选一次。手选会话、切换模式、切页和后台刷新均不抢回焦点。
  useEffect(() => {
    if (!props.open || !sessionsLoaded || !switchingWorkspace || sessionInitError) return;
    if (promptAgentCoordinator.running(activeSessionId)) return;
    if (routedBookId === null) previousSessionId.current = activeSessionId;
    const target = comicBookId !== null
      ? findComicSession(comicBookId, sessions, messages.length ? activeSessionId : undefined)
      : sessions.find(item => item.id === previousSessionId.current)
        || (activeSession?.agentMode !== 'cartoonist' ? activeSession : undefined);
    if (target) { selectSession(target); return; }
    let stale = false;
    void openWorkspaceSession(comicBookId === null ? 'default' : 'cartoonist').then(created => {
      // 新建接口不带列表里的消息数。即使用户已离开，也保留空会话供下次复用。
      const empty = { ...created, messageCount: created.messageCount ?? 0 };
      setSessions(previous => previous.some(item => item.id === empty.id) ? previous : [empty, ...previous]);
      if (!stale) selectSession(empty);
    }).catch(() => {
      if (!stale) setSessionInitError('无法连接助手服务，请确认本地服务正在运行');
    });
    return () => { stale = true; };
  }, [props.open, sessionsLoaded, switchingWorkspace, sessionInitError, sessions, activeSessionId, comicBookId, routedBookId, messages.length]);

  const applyCompactionEvents = (events: PromptAgentEvent[], sessionId: string, restoring = false) => {
    for (const event of events) {
      if (event.type === 'compaction_start') { setAutoCompacting(true); setCompactionNotice(null); }
      if (event.type === 'compaction_end') {
        setAutoCompacting(false);
        if (event.error) setCompactionNotice({ text: event.error, error: true });
        else if (event.context) {
          if (!restoring) setSessions(previous => previous.map(item => item.id === sessionId ? { ...item, context: event.context } : item));
          setCompactionNotice({ text: '上下文已压缩' });
        }
      }
      if (event.type === 'response_end' && !restoring) setSessions(previous => previous.map(item => item.id === sessionId ? { ...item, context: undefined } : item));
      if (event.type === 'done' || event.type === 'error') setAutoCompacting(false);
    }
  };

  useEffect(() => {
    if (!props.open) return;
    setSessionInitError('');
    void Promise.all([
      refreshSessions(),
      promptAgentService.getAvailableModels().then(items => { setModels(items); setModelsLoaded(true); }),
      promptAgentService.getConfig().then(config => setRuntimeWarning(agentRuntimeWarning(config))),
    ]).catch(() => setSessionInitError('无法连接助手服务，请确认本地服务正在运行'));
  }, [props.open]);

  useEffect(() => {
    if (!props.open) return;
    const refreshRuntime = () => {
      void Promise.all([
        refreshSessions(),
        promptAgentService.getAvailableModels().then(items => { setModels(items); setModelsLoaded(true); }),
        promptAgentService.getConfig().then(config => setRuntimeWarning(agentRuntimeWarning(config))),
      ]).catch(() => {});
    };
    window.addEventListener('nai-agent-runtime-changed', refreshRuntime);
    return () => window.removeEventListener('nai-agent-runtime-changed', refreshRuntime);
  }, [props.open, activeSessionId]);

  useEffect(() => {
    if (!props.open || !activeSessionId || running) return;
    // Opening/switching a conversation always starts at its newest message.
    // Keep this flag until the asynchronously loaded history has rendered.
    forceBottomAfterLoadRef.current = true;
    followBottomRef.current = true;
    setFollowingBottom(true);
    const switchingSession = loadedSessionIdRef.current !== activeSessionId;
    if (switchingSession) {
      setMessages([]);
      setVisibleMessageCount(60);
      earlierMessageScrollRef.current = null;
    }
    // 会话加载序号守卫：快速切换会话时，先发出的慢响应不得覆盖新会话的消息
    const loadSeq = ++sessionLoadSeqRef.current;
    void Promise.all([promptAgentService.getSession(activeSessionId), promptAgentService.getTask(activeSessionId)]).then(([items, task]) => {
      if (loadSeq !== sessionLoadSeqRef.current) return;
      taskCursorRef.current = { runId: task.runId || '', cursor: task.cursor || 0, events: task.events || [] };
      setTaskSnapshot(acceptTaskQuestions(task));
      applyCompactionEvents(task.events || [], activeSessionId, true);
      const restored: PanelMessage[] = items.map(item => withPromptReceipt(item, true));
      if ((task.status === 'interrupted' || isAgentTaskRunning(task.status)) && task.events?.length) {
        const replayText = task.events.map(event => {
          if (event.type === 'text_delta') return event.delta;
          if (event.type === 'tool_start') return `\n▸ 开始：${event.toolName}`;
          if (event.type === 'tool_end') return `\n${event.isError ? '✕' : '✓'} 完成：${event.toolName}`;
          if (event.type === 'action') return `\n◆ 操作：${event.action.kind}`;
          return '';
        }).join('').trim();
        restored.push({ id: `task-replay-${activeSessionId}`, role: 'agent', text: `任务执行回放（${task.status === 'interrupted' ? '服务中断' : '仍在执行'}）\n\n${replayText || '没有可恢复的文本事件。'}\n\n${task.status === 'interrupted' ? '你可以继续发送要求。' : '当前任务结束或停止后，可发送下一条要求。'}` });
      }
      if (task.error) restored.push({ id: 'task-error-' + (task.runId || activeSessionId), role: 'error', text: task.error, detail: task.errorDetail, resumable: resumableStop(task.status, task.stopReason) });
      loadedSessionIdRef.current = activeSessionId;
      setMessages(restored);
    }).catch(() => {});
  }, [props.open, activeSessionId]);

  // Re-attach to a computer-side task after a refresh or phone reconnect.
  // Poll quickly only while work is running; idle conversations back off.
  useEffect(() => {
    if (!props.open || !activeSessionId) return;
    let disposed = false;
    let timer = 0;
    let wasRunning = running;
    const poll = async () => {
      let delay = wasRunning ? 2000 : 10000;
      try {
        const prior = taskCursorRef.current;
        const task = await promptAgentService.getTask(activeSessionId, prior.cursor, prior.runId);
        if (disposed) return;
        const incomingEvents = task.events || [];
        const events = task.reset || task.runId !== prior.runId ? task.events || [] : [...prior.events, ...(task.events || [])].slice(-500);
        task.events = events;
        taskCursorRef.current = { runId: task.runId || '', cursor: task.cursor || 0, events };
        applyCompactionEvents(incomingEvents, activeSessionId, !prior.runId || task.reset || task.runId !== prior.runId);
        promptAgentCoordinator.resumePageRequests(activeSessionId, task, () => currentDraftRef.current);
        setTaskSnapshot(acceptTaskQuestions(task));
        const isRunning = isAgentTaskRunning(task.status);
        if (isRunning && !promptAgentCoordinator.running(activeSessionId)) {
          const replay = (task.events || []).map(event => event.type === 'text_delta' ? event.delta : event.type === 'tool_start' ? '\n▸ ' + event.toolName : '').join('');
          setMessages(previous => [...previous.filter(item => !item.id.startsWith('task-replay-')), { id: 'task-replay-' + activeSessionId, role: 'agent', text: replay || '电脑正在执行任务…' }]);
        }
        delay = isRunning ? 2000 : 10000;
        if (isRunning) setRunning(true);
        else if (wasRunning && ['completed', 'failed', 'aborted', 'interrupted'].includes(String(task.status))) {
          if (task.status !== 'completed') interruptGeneration();
          setRunning(false);
          setAutoCompacting(false);
          const history = await promptAgentService.getSession(activeSessionId).catch(() => []);
          if (!disposed) setMessages([...history.map(item => withPromptReceipt(item, true)), ...(task.error ? [{ id: 'task-error-' + (task.runId || activeSessionId), role: 'error' as const, text: task.error, detail: task.errorDetail, resumable: resumableStop(task.status, task.stopReason) }] : [])]);
          void refreshSessions();
        }
        wasRunning = isRunning;
      } catch { /* task polling is best effort */ }
      if (!disposed) timer = window.setTimeout(() => void poll(), delay);
    };
    void poll();
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [props.open, activeSessionId]);

  const activeModel = activeSession ? models.find(item => item.provider === activeSession.provider && item.id === activeSession.model) : undefined;
  // 会话尚未加载或 ensureSession 进行中时 activeSession 为空，绝不能误报模型不可用。
  const modelUnavailable = modelsLoaded && (models.length === 0 || (Boolean(activeSession) && !activeModel));
  useAlertDialogEffect(sessionsLoaded && sessionsLoadError ? sessionsLoadError : '', {
    title: '会话加载失败',
    action: { label: '重试', onClick: () => { void refreshSessions().catch(() => {}); } },
  });
  useAlertDialogEffect(logExportError || '', { title: '导出失败' });
  useAlertDialogEffect(runtimeWarning || '', { title: '提示', tone: 'primary' });
  useAlertDialogEffect(
    modelUnavailable ? (models.length ? '模型不可用，请重新选择' : '请接入模型服务') : '',
    {
      title: '选择模型',
      tone: 'primary',
      action: {
        label: models.length ? '选择模型' : '接入 API',
        onClick: () => {
          if (models.length) setShowModelMenu(true);
          else window.dispatchEvent(new CustomEvent('nai-open-global-settings', { detail: { section: 'agent' } }));
        },
      },
    },
  );
  const supportsImages = Boolean(activeModel?.imageInput);
  const attachmentsFull = (!supportsImages || attachments.filter(item => item.kind === 'image').length >= MAX_IMAGE_ATTACHMENTS)
    && attachments.filter(item => item.kind === 'text').length >= MAX_TEXT_ATTACHMENTS;
  const sessionReady = Boolean(activeSessionId && activeSession && activeModel && !switchingWorkspace);
  const canCompact = sessionReady && !running && !compacting && !modelChanging && messages.some(message => message.role === 'user');
  const trimmedInput = input.trim();
  const slashQuery = trimmedInput.startsWith('/') ? trimmedInput.slice(1).toLocaleLowerCase() : '';
  const slashMenuOpen = props.open && !editingMessageId && !slashDismissed && !composing && !/[\r\n]/.test(input) && trimmedInput.startsWith('/') && !/\s/.test(slashQuery);
  const matchedSlashCommands = slashMenuOpen
    ? AGENT_SLASH_COMMANDS.filter(command => command.names.some(name => name.startsWith(slashQuery) || (command.id === 'compact' && name.includes(slashQuery))))
    : [];
  const showSlashCommand = matchedSlashCommands.length > 0;
  const activeSlashCommand = matchedSlashCommands[Math.min(slashActive, matchedSlashCommands.length - 1)];
  const runningTool = messages.slice().reverse().map(message => message.tools?.find(tool => tool.state === 'running')).find(Boolean);
  const executionStatus = compacting ? '正在压缩上下文…' : running
    ? taskSnapshot.status === 'waiting_user_input' ? '等待你回答' : taskSnapshot.status === 'waiting_confirmation' ? '等待你确认' : taskSnapshot.status === 'executing' ? '正在执行已批准操作' : runningTool ? t("正在{0}", [t(toolLabels[runningTool.name] || runningTool.name)]) : responseStartedRef.current ? '正在生成回复' : '正在准备任务'
    : taskSnapshot.status === 'failed' ? '上次任务失败' : taskSnapshot.status === 'aborted' ? '已停止' : taskSnapshot.status === 'interrupted' ? '服务已中断' : !sessionReady ? modelsLoaded ? '请配置或选择模型服务' : '正在加载对话' : editingMessageId ? '正在编辑旧消息' : '准备就绪';

  useLayoutEffect(() => {
    const anchor = earlierMessageScrollRef.current;
    const element = scrollRef.current;
    if (!anchor || !element) return;
    earlierMessageScrollRef.current = null;
    element.scrollTop = anchor.top + element.scrollHeight - anchor.height;
  }, [visibleMessageCount]);

  useLayoutEffect(() => {
    if (!props.open) return;
    const force = forceBottomAfterLoadRef.current;
    if (!force && !followBottomRef.current) return;
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior: force || running ? 'auto' : appearanceScrollBehavior() });
    // Do not consume the force flag while the old message list is being
    // cleared. The next render containing loaded history must still jump.
    if (force && messages.length > 0) forceBottomAfterLoadRef.current = false;
  }, [messages, running, props.open, displayPreferences.thinkingExpanded, displayPreferences.toolsExpanded]);

  useLayoutEffect(() => {
    if (!props.open) return;
    forceBottomAfterLoadRef.current = true;
    followBottomRef.current = true;
    setFollowingBottom(true);
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [props.open, activeSessionId]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!props.open || !element) return;
    // toggle 不冒泡，使用原生捕获监听覆盖思考与嵌套工具详情。
    const opened = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLDetailsElement && target.open && followBottomRef.current && target.closest('article') === element.querySelector('article:last-of-type')) element.scrollTo({ top: element.scrollHeight, behavior: 'auto' });
    };
    element.addEventListener('toggle', opened, true);
    return () => element.removeEventListener('toggle', opened, true);
  }, [props.open]);

  useEffect(() => {
    if (!props.open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // 电脑端停靠时面板不是模态窗口：只要有其他可见窗口，Esc 就归那个窗口。
      const ownsEscape = window.innerWidth >= 1024 ? !hasExposedModalOutside(panelRef.current) : isTopmostModal(panelRef.current);
      if (ownsEscape) {
        if (sessionMenuId) {
          setSessionMenuId('');
          return;
        }
        if (showMoreMenu) {
          setShowMoreMenu(false);
          return;
        }
        if (showModelMenu) {
          setShowModelMenu(false);
          return;
        }
        if (showSessions) {
          setShowSessions(false);
          return;
        }
        if (editingMessageId) {
          setEditingMessageId('');
          setInput('');
          setCharacterReferences([]); setMention(null); setReferenceLimitNotice('');
          return;
        }
        closePanel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [props.open, sessionMenuId, showMoreMenu, showModelMenu, showSessions, editingMessageId]);

  useEffect(() => {
    if (!sessionMenuId) return;
    const closeOnOutsidePointerDown = (event: PointerEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('[data-session-menu]')) return;
      setSessionMenuId('');
    };
    window.addEventListener('pointerdown', closeOnOutsidePointerDown);
    return () => window.removeEventListener('pointerdown', closeOnOutsidePointerDown);
  }, [sessionMenuId]);

  useEffect(() => {
    if (!showMoreMenu) return;
    const closeOnOutsidePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !moreMenuRef.current?.contains(event.target)) setShowMoreMenu(false);
    };
    window.addEventListener('pointerdown', closeOnOutsidePointerDown);
    return () => window.removeEventListener('pointerdown', closeOnOutsidePointerDown);
  }, [showMoreMenu]);

  if (!props.open && !hasOpened) return null;

  const exportAuditLog = async () => {
    if (!activeSessionId || exportingLog) return;
    setExportingLog(true);
    setLogExportError('');
    try {
      const exportTarget = beginExportTarget();
      const log = await promptAgentService.getAuditLog(activeSessionId);
      const blob = new Blob([`${JSON.stringify(log, null, 2)}\n`], { type: 'application/json;charset=utf-8' });
      const title = (activeSession?.title || 'agent').replace(/[\\/:*?"<>|]/g, '_').slice(0, 36);
      const { downloadFile } = await import('../services/fileDownload');
      await downloadFile(blob, `nai-agent-log-${title || 'session'}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, exportTarget, { category: 'backups' });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setLogExportError(error instanceof Error ? error.message : '导出日志失败');
    } finally {
      setExportingLog(false);
    }
  };

  const compactContext = async () => {
    if (!canCompact) return;
    const sessionId = activeSessionId;
    setCompacting(true); setCompactionNotice(null);
    try {
      const result = await promptAgentService.compactSession(sessionId);
      const [history, updatedSessions] = await Promise.all([promptAgentService.getSession(sessionId), promptAgentService.listSessions()]);
      setSessions(updatedSessions.map(item => item.id === sessionId && result.context ? { ...item, context: result.context } : item));
      if (composerSessionRef.current !== sessionId) return;
      ++sessionLoadSeqRef.current;
      setMessages(history.map(item => withPromptReceipt(item, true)));
      setCompactionNotice({ text: result.compacted ? '上下文已压缩' : '当前上下文无需压缩' });
    } catch (error) {
      if (composerSessionRef.current === sessionId) setCompactionNotice({ text: error instanceof Error ? error.message : '压缩上下文失败', error: true });
    } finally { setCompacting(false); }
  };

  const executeSlashCommand = (commandId: AgentSlashCommandId = activeSlashCommand?.id || 'compact') => {
    if (editingMessageId) return;
    if (commandId === 'compact') {
      if (!canCompact) return;
      setInput(previous => previous === input ? '' : previous);
      setSlashDismissed(true);
      void compactContext();
      return;
    }
    if (!sessionReady || running || compacting || agentModeSavingRef.current || !sessionsLoaded) return;
    const targetMode: PromptAgentMode = commandId;
    void (async () => {
      if (currentAgentMode !== targetMode) {
        const switched = await updateSessionAgentMode(targetMode);
        if (!switched) return;
      } else {
        setSlashNotice(targetMode === 'cartoonist' ? '已处于漫画家模式' : '当前已是普通模式');
      }
      setInput(previous => previous === input ? '' : previous);
      setSlashDismissed(true);
      setSlashActive(0);
    })();
  };

  const mentionEnabled = !editingMessageId;
  const showMentionList = Boolean(mention) && mentionEnabled;
  const syncMention = (value: string, caret: number) => {
    // 选择候选后恢复光标会触发一次 select；此时浏览器里的 DOM 值可能还没提交，
    // 不能再按旧值把候选弹回来。
    if (justChoseMentionRef.current) { setMention(null); return; }
    const next = mentionEnabled ? findCharacterMention(value, caret) : null;
    setMention(previous => previous && next && previous.start === next.start && previous.end === next.end && previous.query === next.query ? previous : next);
  };
  const chooseMention = (option: AgentCharacterMentionOption) => {
    if (!mention) return;
    const key = option.name.normalize('NFKC').toLowerCase();
    const duplicate = characterReferences.some(item => item.name.normalize('NFKC').toLowerCase() === key);
    if (!duplicate && characterReferences.length >= referenceLimit) {
      setReferenceLimitNotice(t('当前模型最多引用 {0} 个角色', [referenceLimit]));
      return;
    }
    setReferenceLimitNotice('');
    const inserted = `@${option.name} `;
    setInput(previous => `${previous.slice(0, mention.start)}${inserted}${previous.slice(mention.end)}`);
    setMention(null);
    setCharacterReferences(previous => previous.some(item => item.name.normalize('NFKC').toLowerCase() === key) ? previous : [...previous, toAgentCharacterReference(option)]);
    const caret = mention.start + inserted.length;
    justChoseMentionRef.current = true;
    // 页面在后台时 requestAnimationFrame 可能暂停；用定时器兜底恢复，避免候选永久失效。
    window.setTimeout(() => { justChoseMentionRef.current = false; }, 0);
    requestAnimationFrame(() => {
      const textarea = inputRef.current;
      if (textarea) { textarea.focus(); textarea.setSelectionRange(caret, caret); }
      justChoseMentionRef.current = false;
    });
  };

  const handleComposerKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (composing || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (showMentionList && mentionOptions.length) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setMention(null); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setMentionActive(previous => (previous + (event.key === 'ArrowDown' ? 1 : mentionOptions.length - 1)) % mentionOptions.length);
        return;
      }
      if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
        event.preventDefault();
        const option = mentionOptions[Math.min(mentionActive, mentionOptions.length - 1)];
        if (option) chooseMention(option);
        return;
      }
    }
    if (showSlashCommand) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setSlashDismissed(true); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setSlashActive(previous => (previous + (event.key === 'ArrowDown' ? 1 : matchedSlashCommands.length - 1)) % matchedSlashCommands.length);
        return;
      }
      if (event.key === 'Tab' && !event.shiftKey) { event.preventDefault(); if (activeSlashCommand) setInput(activeSlashCommand.display); setSlashActive(0); return; }
      if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); if (activeSlashCommand) executeSlashCommand(activeSlashCommand.id); return; }
    }
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void run(); }
  };

  const handleConfirmedAction = (event: Extract<PromptAgentEvent, { type: 'action' }>) => {
    const approvalKey = props.apiKey;
    const assertApprovalTarget = () => {
      if (approvalKey !== currentKeyRef.current) throw agentOperationError('当前 Key 已变化，请重新提出请求', 'key_changed');
      if (!uiActiveRef.current) throw agentOperationError('当前页面或创作目标已变化，请重新提出请求', 'target_changed');
    };
    if (event.action.kind === 'request_project_action') {
            const patch = event.action.patch;
            void (async () => {
              let approved = false;
              const isEncoding = patch.action === 'encode_vibe';
              const encodingCost = Number(patch.payload?.estimatedCost);
              const isLocalAccess = patch.action === 'grant_local_image_folder';
              const isHistoryMove = ['delete_history', 'clear_history', 'cleanup_history'].includes(patch.action);
              const isHistoryRestore = patch.action === 'restore_history';
              const isHistoryPurge = patch.action === 'purge_history';
              const rollDelete = patch.action === 'delete_roll_experiment' || patch.action === 'delete_roll_preset';
              const rollCharge = ['run_roll_round', 'run_roll_series', 'generate_roll_pending'].includes(patch.action);
              // Roll 删除始终二次确认，标准权限下的本轮费用不沿用之前的确认。
              const fullAccess = !rollDelete && !rollCharge && (await promptAgentService.getConfig().catch(() => null))?.permissionMode === 'full';
              const accepted = fullAccess ? true : await confirmAction({ ...(isHistoryPurge || rollDelete || rollCharge ? {} : { rememberKey: `agent.project.${patch.action}`, rememberScope: isEncoding ? confirmationCostScope(approvalKey, encodingCost, 1, Number.POSITIVE_INFINITY, [patch.payload?.model, patch.payload?.informationExtracted]) : isLocalAccess ? [approvalKey, patch.payload] : patch.payload }), title: patch.title, message: patch.consequence, confirmLabel: isHistoryMove ? '移入回收站' : isHistoryPurge ? '永久删除，无法恢复' : isHistoryRestore ? '恢复所选历史' : isEncoding ? Number.isFinite(encodingCost) ? `消耗 ${encodingCost} Anlas 并生成` : '确认费用并生成' : isLocalAccess ? patch.payload?.access === 'write' ? '允许保存' : '允许读取' : '确认执行', ...(isEncoding || isLocalAccess ? {} : { tone: 'danger' as const }) });
              if (!accepted) {
                await promptAgentService.control(activeSessionId, 'confirm', patch.requestId, { requestId: patch.requestId, accepted: false }).catch(() => {});
                setMessages(previous => [...previous, { id: createUuid(), role: 'agent', text: isLocalAccess ? '未开放该图片目录。' : '已取消该项目操作，没有修改数据。' }]);
                return;
              }
              try {
                assertApprovalTarget();
                await promptAgentService.control(activeSessionId, 'confirm', patch.requestId, { requestId: patch.requestId, accepted: true });
                approved = true;
                let receipt: Awaited<ReturnType<typeof promptAgentService.executeProjectAction>> | undefined;
                if (patch.action === 'encode_vibe') {
                  if (!props.apiKey) throw new Error('请先在全局设置中填写 NovelAI API Key');
                  await vibeService.encode(patch.resourceId || '', Number(patch.payload?.informationExtracted ?? 1), props.apiKey, typeof patch.payload?.model === 'string' ? patch.payload.model : undefined);
                  await promptAgentService.control(activeSessionId, 'finalize', patch.requestId, { requestId: patch.requestId, success: true, result: { action: patch.action, resourceId: patch.resourceId } });
                } else if (patch.action === 'clear_mobile_cache') {
                  await clearMobileThumbnailCache();
                  await promptAgentService.control(activeSessionId, 'finalize', patch.requestId, { requestId: patch.requestId, success: true, result: { action: patch.action } });
                } else receipt = await promptAgentService.executeProjectAction({ action: patch.action, resourceId: patch.resourceId, payload: patch.payload, sessionId: activeSessionId, confirmationRequestId: patch.requestId });
                if (patch.action !== 'grant_local_image_folder') window.dispatchEvent(new CustomEvent('nai-project-data-changed', { detail: patch }));
                const isHistory = isHistoryMove || isHistoryRestore || isHistoryPurge;
                if (isHistory) {
                  const verb = isHistoryMove ? '移入回收站' : isHistoryRestore ? '恢复' : '永久删除';
                  const counted = receipt && ['requestedCount', 'completedCount', 'skippedCount', 'failedCount'].every(key => Number.isSafeInteger(receipt[key as keyof typeof receipt]) && Number(receipt[key as keyof typeof receipt]) >= 0)
                    && receipt.requestedCount === Number(receipt.completedCount) + Number(receipt.skippedCount) + Number(receipt.failedCount);
                  const success = counted && receipt?.ok === true && receipt.success === true && !receipt.partial && !receipt.skippedCount && !receipt.failedCount && !['partial', 'blocked', 'failed', 'unconfirmed'].includes(receipt.outcome || '');
                  const reasons = [...(receipt?.skipped || []), ...(receipt?.failed || []), ...(receipt?.warnings || [])].slice(0, 5).map(item => `${item.id}：${item.reasons.join('、')}`).join('；');
                  setMessages(previous => [...previous, { id: createUuid(), role: success ? 'agent' : 'error', text: counted && receipt
                    ? `历史${verb}回执：请求 ${receipt.requestedCount} 条，已完成 ${receipt.completedCount} 条，跳过 ${receipt.skippedCount} 条，失败 ${receipt.failedCount} 条。${reasons ? ` ${reasons}` : ''}${receipt.partialDetails ? ' 明细已截短，可在本轮续读完整回执。' : ''}`
                    : receipt?.error || '未收到完整历史操作回执，请回读实际状态；不要重复执行。' }]);
                  return;
                }
                if (patch.action !== 'encode_vibe' && patch.action !== 'clear_mobile_cache' && (receipt?.ok !== true || receipt.success === false || receipt.partial || receipt.outcome === 'partial' || receipt.outcome === 'failed')) {
                  const partial = receipt?.partial || receipt?.outcome === 'partial';
                  setMessages(previous => [...previous, { id: createUuid(), role: 'error', text: partial ? `该项目操作仅部分完成：已完成 ${receipt?.completedCount ?? '未知'} 项，失败 ${receipt?.failedCount ?? '未知'} 项。` : receipt?.error || '该项目操作未完成，请核对实际结果。' }]);
                  return;
                }
                setMessages(previous => [...previous, { id: createUuid(), role: 'agent', text: patch.action === 'grant_local_image_folder' ? `已允许本次对话${patch.payload?.access === 'write' ? '保存图片到' : '读取图片目录'}：${String(patch.payload?.directory || '')}。` : fullAccess ? '已在完全访问权限下自动完成该项目操作。' : '已在你确认后完成该项目操作。' }]);
              } catch (error) {
                const result = agentGenerationFailure(error);
                if (approved) await promptAgentService.control(activeSessionId, 'finalize', patch.requestId, { requestId: patch.requestId, success: false, result }).catch(() => {});
                else await promptAgentService.control(activeSessionId, 'confirm', patch.requestId, { requestId: patch.requestId, accepted: false, result }).catch(() => {});
                setMessages(previous => [...previous, { id: createUuid(), role: 'error', text: error instanceof Error ? error.message : '项目操作失败' }]);
              }
            })();
          } else if (event.action.kind === 'request_generation') {
            const generationAction = event.action;
            void (async () => {
              let approved = false;
              const requestId = generationAction.patch.requestId;
              try {
                assertApprovalTarget();
                // 流持续期间页面可切换模型／模式，回调必须读取最新编辑器，不能沿用发送时的闭包。
                const generationProps = currentPropsRef.current;
                generationInterruptRef.current = generationProps.onGenerationInterrupted;
                const success = await generationProps.onRequestGeneration(event.draft || currentDraftRef.current, generationAction.patch.reason, async () => {
                  assertApprovalTarget();
                  await promptAgentService.control(activeSessionId, 'confirm', requestId, { requestId, accepted: true });
                  approved = true;
                }, generationAction.patch.count, generationAction.patch.placement);
                const receipt = normalizeAgentGenerationResult(success);
                await promptAgentService.control(activeSessionId, approved ? 'finalize' : 'confirm', requestId, { requestId, accepted: false, success: receipt.success, result: receipt });
                if (!receipt.success && receipt.outcome !== 'cancelled') setMessages(previous => [...previous, { id: createUuid(), role: 'error', text: receipt.error || '生成失败' }]);
              } catch (error) {
                await promptAgentService.control(activeSessionId, approved ? 'finalize' : 'confirm', requestId, { requestId, accepted: false, success: false, result: agentGenerationFailure(error) }).catch(() => {});
                setMessages(previous => [...previous, { id: createUuid(), role: 'error', text: error instanceof Error ? error.message : '生成失败' }]);
              } finally {
                generationInterruptRef.current = undefined;
              }
            })();
          }
  };

  const run = async (suggestion?: string, mode: 'prompt' | 'retry' | 'resume' = 'prompt') => {
    const runInput = suggestion ?? input;
    const slash = mode === 'prompt' && !editingMessageId ? parseAgentSlashInput(runInput) : null;
    if (slash?.command === 'compact') { executeSlashCommand('compact'); return; }
    if (running || compacting) return;
    let effectiveAgentMode = currentAgentMode;
    let rawTypedInput = runInput;
    let slashTail = false;
    if (slash) {
      if (!slash.rest) { executeSlashCommand(slash.command); return; }
      if (!sessionReady || !sessionsLoaded || modelChanging || attachmentLoadingRef.current || agentModeSavingRef.current) return;
      if (currentAgentMode !== slash.command) {
        const switched = await updateSessionAgentMode(slash.command);
        if (!switched) return;
      }
      effectiveAgentMode = slash.command;
      rawTypedInput = slash.rest;
      slashTail = true;
    }
    const rawTyped = rawTypedInput.trim();
    const imageAttachments = attachments.filter(attachment => attachment.kind === 'image');
    const existingTextAttachments = attachments.filter(attachment => attachment.kind === 'text');
    // 非粘贴拼接等路径使正文超过 8000 字符时，发送前自动封装为 .md 附件，避免丢失或阻塞。
    const autoTextAttachment = mode === 'prompt' && rawTyped.length > AUTO_ATTACH_TOTAL_CHARS && existingTextAttachments.length < MAX_TEXT_ATTACHMENTS
      ? toAutoTextAttachment(rawTyped, attachments)
      : null;
    const effectiveAttachments = autoTextAttachment ? [...attachments, autoTextAttachment] : attachments;
    const typed = autoTextAttachment ? '' : rawTyped;
    // 文字类文件并进消息正文，图片仍走看图通道；两者都不要求用户改输入框。
    const attachmentText = mode === 'prompt' ? agentAttachmentsText(effectiveAttachments) : '';
    const prompt = [typed, attachmentText].filter(Boolean).join('\n\n')
      || (mode === 'prompt' && imageAttachments.length ? '请分析我附带的图片，并结合项目内容给出建议。' : '');
    // 引用标签与正文保持一致：正文里已经没有 @名称 的引用不再发送。
    const activeReferences = characterReferences.filter(reference => rawTyped.includes(`@${reference.name}`));
    if (!sessionReady || modelChanging || attachmentLoadingRef.current || !activeSessionId || !activeSession || (mode !== 'retry' && !prompt)) return;
    if (mode === 'prompt' && !editingMessageId && imageAttachments.length && !supportsImages) {
      setMessages(previous => [...previous, { id: createUuid(), role: 'error', text: '当前模型不支持图片输入，请在发送键旁选择支持图片的模型。' }]);
      return;
    }
    let effectiveMode = mode;
    let revisedMessages: PanelMessage[] | null = null;
    if (editingMessageId && mode === 'prompt') {
      try {
        revisedMessages = (await promptAgentService.reviseMessage(activeSessionId, editingMessageId, prompt, activeReferences)).map(item => ({ ...item }));
        effectiveMode = 'retry';
        setEditingMessageId('');
        setCharacterReferences([]); setMention(null); setReferenceLimitNotice('');
      } catch (error) {
        setMessages(previous => [...previous, { id: createUuid(), role: 'error', text: error instanceof Error ? error.message : '编辑消息失败' }]);
        return;
      }
    }
    const assistantId = createUuid();
    // 接续时旧的停止提示不再提供按钮；新的结果另起一条提示。
    setMessages(previous => [...(revisedMessages || previous).map(item => item.resumable ? { ...item, resumable: false } : item), ...(effectiveMode !== 'retry' ? [{ id: createUuid(), role: 'user' as const, text: prompt, ...(activeReferences.length ? { characterReferences: activeReferences } : {}) }] : []), { id: assistantId, role: 'agent', text: '' }]);
    currentAssistantIdRef.current = assistantId;
    responseStartedRef.current = false;
    if (effectiveMode === 'prompt') { if (slashTail) setInput(previous => previous === runInput ? '' : previous); else setInput(''); setAttachments([]); setCharacterReferences([]); setMention(null); setReferenceLimitNotice(''); }
    else if (editingMessageId) setInput('');
    setRunning(true);
    setTaskSnapshot({ status: 'preparing' });
    const runSnapshot = structuredClone(props.draft);
    props.onRunStart(runSnapshot);
    let labChanged = false;
    let liveApplied = false;
    let liveVersionPromise: Promise<AgentPromptCheckpoint | void> | null = null;
    let navigationTarget: { view: 'list' | 'characters' | 'content-library' | 'prompts' | 'content-roll' | 'content-roll-library' | 'library' | 'aitag' | 'danbooru' | 'pixiv' | 'codex' | 'inspiration' | 'history' | 'footprint' | 'playground' | 'comic' | 'roll'; id?: string } | null = null;
    const controller = new AbortController();
    try {
      const imageDisplay = getMobileImageDisplayPreferences();
      await promptAgentCoordinator.run({ apiKey: props.apiKey, sessionId: activeSessionId, message: prompt, mode: effectiveMode, agentMode: effectiveAgentMode, images: effectiveMode === 'prompt' ? imageAttachments.map(({ data, mimeType }) => ({ data, mimeType })) : [], characterReferences: effectiveMode === 'prompt' ? activeReferences : [], draft: props.draft, context: { clientSettings: {
        language: getLanguage(),
        currentPage: (() => {
          const view = getAgentActiveView();
          const comic = view === 'comic' ? getComicAgentSnapshot() || undefined : undefined;
          return { view, title: getAgentViewLabel(view), capturedAt: Date.now(), ...(comic ? { comic } : {}) };
        })(),
        themeMode: localStorage.getItem('nai_theme') || 'system', safeMode: localStorage.getItem('nai_safe_mode') === 'true', safeModeStartup: readSafeModeStartupPreference(),
        imageLayout: imageDisplay.layout, imageColumns: imageDisplay.columns, mobileCache: getMobileCacheStats(), novelAiKeyConfigured: Boolean(props.apiKey),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        autoShowGenerated: displayPreferences.autoShowGenerated,
        forceEmptySeed: getForceEmptySeed(), forceFreeResolution: getForceFreeResolution(),
        tagAssistEnabled: props.tagAssistEnabled, splitPromptFields: props.splitPromptFields ?? false, promptClassificationEnabled: props.promptClassificationEnabled ?? false,
      } } }, event => {
        if (event.type === 'project_changed') window.dispatchEvent(new CustomEvent('nai-project-data-changed', { detail: { resource: event.resource } }));
        if (event.type === 'error' || event.type === 'done' && event.status && event.status !== 'completed') interruptGeneration();
        if (!uiActiveRef.current) return;
        applyCompactionEvents([event], activeSessionId);
        if (event.runId && event.type !== 'request_question') setTaskSnapshot(previous => ({ ...previous, runId: event.runId }));
        if (event.type === 'request_question') setTaskSnapshot(previous => {
          if (answeredQuestionsRef.current.has(questionKey(event.request)) || previous.runId && previous.runId !== event.request.runId
            || ['completed', 'failed', 'aborted', 'interrupted'].includes(String(previous.status))) return previous;
          return acceptTaskQuestions({ ...previous, status: 'waiting_user_input', runId: event.request.runId, pendingQuestions: [...(previous.pendingQuestions || []).filter(item => item.requestId !== event.request.requestId), event.request] });
        });
        if (event.type === 'question_answered') setTaskSnapshot(previous => {
          answeredQuestionsRef.current.add(`${event.runId || previous.runId}:${event.requestId}`);
          for (const item of previous.pendingQuestions || []) if (item.requestId === event.requestId) answeredQuestionsRef.current.add(questionKey(item));
          return { ...previous, status: previous.status === 'waiting_user_input' ? 'running' : previous.status, pendingQuestions: previous.pendingQuestions?.filter(item => item.requestId !== event.requestId) };
        });
        if (event.type === 'response_start') {
          if (responseStartedRef.current) {
            const nextId = createUuid();
            currentAssistantIdRef.current = nextId;
            setMessages(previous => [...previous, { id: nextId, role: 'agent', text: '' }]);
          } else responseStartedRef.current = true;
        }
        // React 可批量延迟执行更新；在事件到达时固定归属，避免下一轮覆盖上一轮收据。
        const responseId = currentAssistantIdRef.current;
        if (event.type === 'text_delta') setMessages(previous => previous.map(item => item.id === responseId ? { ...item, text: item.text + event.delta } : item));
        if (event.type === 'thinking_delta') setMessages(previous => previous.map(item => item.id === responseId ? { ...item, thinking: (item.thinking || '') + event.delta } : item));
        if (event.type === 'response_end') setMessages(previous => previous.map(item => item.id === responseId ? { ...item, model: event.model, provider: event.provider, usage: event.usage, stopReason: event.stopReason, timestamp: event.timestamp } : item));
        if (event.type === 'tool_start') setMessages(previous => previous.map(item => item.id === responseId ? { ...item, tools: [...(item.tools || []), { id: event.toolCallId, name: event.toolName, args: event.args, state: 'running' }] } : item));
        if (event.type === 'tool_end') setMessages(previous => previous.map(item => item.id === responseId ? { ...item, tools: (item.tools || []).map(tool => tool.id === event.toolCallId ? { ...tool, result: event.result, state: event.isError ? 'error' : 'done' } : tool) } : item));
        if (event.type === 'action') {
          if (event.action.kind === 'request_project_action' || event.action.kind === 'request_generation') handleConfirmedAction(event); else if (event.action.kind === 'set_client_preferences') {
            const patch = event.action.patch;
            if (patch.themeMode) {
              localStorage.setItem('nai_theme', patch.themeMode);
              window.dispatchEvent(new CustomEvent('nai-agent-theme-change', { detail: patch.themeMode }));
            }
            if (patch.safeMode !== undefined) {
              localStorage.setItem('nai_safe_mode', String(patch.safeMode));
              window.dispatchEvent(new CustomEvent('nai-agent-safe-mode-change', { detail: patch.safeMode }));
            }
            if (patch.safeModeStartup !== undefined) localStorage.setItem('nai_safe_mode_startup', String(patch.safeModeStartup));
            if (patch.imageLayout || patch.imageColumns !== undefined || typeof patch.desktopColumns === 'number') {
              const current = getMobileImageDisplayPreferences();
              const nextDesktop = typeof patch.desktopColumns === 'number' && [1, 2, 3, 4, 5, 6, 7].includes(patch.desktopColumns)
                ? (patch.desktopColumns as 1 | 2 | 3 | 4 | 5 | 6 | 7)
                : current.desktopColumns;
              setMobileImageDisplayPreferences({ layout: patch.imageLayout || current.layout, columns: patch.imageColumns ?? current.columns, desktopColumns: nextDesktop });
            }
            if (patch.mobileCacheLimit !== undefined) setMobileCacheLimitMb(patch.mobileCacheLimit);
            window.dispatchEvent(new CustomEvent('nai-agent-ui-preferences', { detail: patch }));
          } else if (event.action.kind === 'navigate_view') {
            navigationTarget = event.action.patch;
          } else {
            labChanged = true;
            // 工具修改实时直写当前编辑区未保存草稿（绝不自动保存风格串），并在首次写入前留存本轮快照供一键撤回。
            if (event.draft) {
              liveApplied = true;
              if (!liveVersionPromise) {
                liveVersionPromise = Promise.resolve(saveBeforePromptApplication(activeSessionId, 'before_apply')(runSnapshot, event.draft)).catch(() => undefined);
              }
              void Promise.resolve(currentPropsRef.current.onFinalDraft(event.draft, false)).catch(reportControlError);
            }
          }
        }
        if (event.type === 'error') throw Object.assign(new Error(event.error), { detail: event.errorDetail });
        if (event.type === 'done') {
          const completed = !event.status || event.status === 'completed';
          setTaskSnapshot(previous => ({ ...previous, status: event.status || 'completed', pendingQuestions: [], finalDraft: event.draft, error: event.error, errorDetail: event.errorDetail, stopReason: event.stopReason }));
          if (event.promptChange) setMessages(previous => previous.map(item => item.id === responseId ? { ...item, promptChange: event.promptChange } : item));
          if ((labChanged || event.draftChanged) && completed) {
            if (liveApplied) {
              const finalDraft = event.draft;
              void Promise.resolve(currentPropsRef.current.onFinalDraft(finalDraft, false)).catch(reportControlError);
              if (event.promptChange) {
                const change = event.promptChange;
                const record = recordPromptApplication(change, activeSessionId);
                void Promise.resolve(liveVersionPromise).then(saved => {
                  record(runSnapshot, finalDraft, saved ? { beforeVersionId: saved.versionId, selectedAfter: finalDraft } : undefined);
                  if (saved?.finish) void saved.finish(finalDraft).catch(() => {});
                }).catch(reportControlError);
              }
            } else {
              const applied = currentPropsRef.current.onFinalDraft(event.draft, false, event.promptChange ? recordPromptApplication(event.promptChange, activeSessionId) : undefined, saveBeforePromptApplication(activeSessionId, 'before_apply', event.promptChange?.id));
              void Promise.resolve(applied).catch(reportControlError);
            }
          }
          if (navigationTarget) {
            window.dispatchEvent(new CustomEvent('nai-agent-navigate', { detail: navigationTarget }));
            props.onClose();
          }
          if (!completed) {
            const reason = event.error || (event.status === 'aborted' ? '任务已停止。' : '任务没有完成，请查看工具回执。');
            setMessages(previous => [...previous, { id: 'task-error-' + (event.runId || activeSessionId), role: 'error', text: reason, detail: event.errorDetail, resumable: resumableStop(event.status, event.stopReason) }]);
          } else if (!event.message) setMessages(previous => previous.map(item => item.id === responseId && !item.text ? { ...item, text: labChanged ? '修改已实时写入当前编辑区；可核对或一键撤回。' : '本轮处理已结束，请核对工具回执。' } : item));
          // 已完成但回复被截断等情况：结果照常交付，同时如实提示。
          const notice = completed ? event.error : undefined;
          if (notice) setMessages(previous => [...previous, { id: 'task-error-' + (event.runId || activeSessionId), role: 'error', text: notice, detail: event.errorDetail, resumable: resumableStop(event.status, event.stopReason) }]);
        }
      }, () => currentDraftRef.current);
    } catch (error) {
      if (controller.signal.aborted) {
        setMessages(previous => previous.map(item => item.id === assistantId && !item.text ? { ...item, text: '已停止。' } : item));
      } else {
        setMessages(previous => [...previous.filter(item => item.id !== assistantId || item.text || item.tools?.length || item.visionUsage?.length), { id: createUuid(), role: 'error', text: error instanceof Error ? error.message : '助手执行失败', detail: error instanceof Error ? (error as Error & { detail?: string }).detail : undefined }]);
      }
    } finally {
      setRunning(false);
      setAutoCompacting(false);
      void refreshSessions();
    }
  };

  const reset = async () => {
    if (running || compacting || !activeSessionId || !activeSession) return;
    if (!await confirmAction({ rememberKey: 'agent.conversation.clear', title: '清空当前助手对话？', message: '只会删除这条对话的聊天记录，不影响项目资料、图片或设置。', confirmLabel: '清空对话', tone: 'danger' })) return;
    try { await promptAgentService.resetSession(activeSessionId); setMessages([]); setSessions(previous => previous.map(item => item.id === activeSessionId ? { ...item, context: undefined } : item)); } catch (error) { reportControlError(error); }
  };

  const createSession = async () => {
    if (running || compacting) return;
    setBusySessionAction(true);
    try {
      const created = await promptAgentService.createSession({ agentMode: currentAgentMode });
      selectSession(created);
      await refreshSessions();
      setMessages([]);
      setShowSessions(false);
    } finally { setBusySessionAction(false); }
  };

  const saveSessionTitle = async (session: PromptAgentSession) => {
    if (compacting) return;
    const title = editingTitle.trim();
    if (!title || title === session.title) { setEditingSessionId(''); return; }
    const updated = await promptAgentService.updateSession(session.id, { title });
    setSessions(previous => previous.map(item => item.id === updated.id ? { ...item, ...updated } : item));
    setEditingSessionId('');
  };

  const deleteSession = async (session: PromptAgentSession) => {
    if (running || compacting || sessions.length <= 1) return;
    const accepted = await confirmAction({ rememberKey: 'agent.conversation.delete', title: '删除这条助手对话？', message: `“${session.title}”的消息记录会从电脑删除，项目资料不会受到影响。`, confirmLabel: '删除对话', tone: 'danger' });
    if (!accepted) return;
    try {
      await promptAgentService.deleteSession(session.id);
      const remaining = sessions.filter(item => item.id !== session.id);
      setSessions(remaining);
      if (promptAgentCoordinator.selectedSessionId() === session.id) {
        selectSession(remaining[0]);
      }
    } catch (error) { reportControlError(error); }
  };

  const updateSessionModel = async (model: PromptAgentModel) => {
    if (!activeSession || running || compacting) return;
    const updated = await promptAgentService.updateSession(activeSession.id, { provider: model.provider, model: model.id });
    setSessions(previous => previous.map(item => item.id === updated.id ? { ...item, ...updated, context: undefined } : item));
  };

  const updateThinkingLevel = async (thinkingLevel: PromptAgentThinkingLevel) => {
    if (!activeSession || running || compacting) return;
    const updated = await promptAgentService.updateSession(activeSession.id, { thinkingLevel });
    setSessions(previous => previous.map(item => item.id === updated.id ? { ...item, ...updated } : item));
  };

  const fillComicAction = (prompt: string) => {
    setInput(previous => previous.trimEnd().endsWith(prompt) ? previous : previous.trim() ? previous + '\n' + prompt : prompt);
    inputRef.current?.focus();
  };
  const workspaceMode = comicBookId !== null ? 'cartoonist' : 'default';
  const currentAgentMode: PromptAgentMode = switchingWorkspace ? workspaceMode : activeSession?.agentMode || pendingAgentMode;
  const updateSessionAgentMode = async (mode: PromptAgentMode): Promise<boolean> => {
    if (agentModeSavingRef.current || running || compacting) return false;
    setPendingAgentMode(mode);
    if (!activeSession) return true;
    if (currentAgentMode === mode) return true;
    agentModeSavingRef.current = true;
    setAgentModeSaving(true);
    try {
      const updated = await promptAgentService.updateSession(activeSession.id, { agentMode: mode });
      setSessions(previous => previous.map(item => item.id === updated.id ? { ...item, ...updated } : item));
      selectSession(updated);
      return true;
    } catch (error) {
      setPendingAgentMode(currentAgentMode);
      setMessages(previous => [...previous, { id: createUuid(), role: 'error', text: error instanceof Error ? error.message : '切换助手模式失败' }]);
      return false;
    } finally { agentModeSavingRef.current = false; setAgentModeSaving(false); }
  };
  const modeSwitchDisabled = running || compacting || agentModeSaving || !sessionsLoaded || switchingWorkspace;

  const availableThinkingLevels = activeModel?.thinkingLevels?.length
    ? activeModel.thinkingLevels
    : activeModel?.reasoning ? ['off', 'minimal', 'low', 'medium', 'high'] as PromptAgentThinkingLevel[] : ['off'] as PromptAgentThinkingLevel[];
  const selectedThinkingLevel = availableThinkingLevels.includes(activeSession?.thinkingLevel || 'off')
    ? activeSession?.thinkingLevel || 'off'
    : availableThinkingLevels.includes('medium') ? 'medium' : availableThinkingLevels[0] || 'off';

  const copyMessage = async (messageId: string, value: string) => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else throw new Error('clipboard-unavailable');
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      if (!copied) throw new Error('copy-failed');
    }
    setCopiedMessageId(messageId);
    window.setTimeout(() => setCopiedMessageId(current => current === messageId ? '' : current), 1400);
  };

  const reportControlError = (error: unknown) => setMessages(previous => [...previous, { id: createUuid(), role: 'error', text: error instanceof Error ? error.message : '任务控制失败，请检查电脑连接后重试' }]);
  const answerQuestion = async (request: AgentQuestionRequest, answers: AgentQuestionAnswer[]) => {
    const sessionId = activeSessionId;
    await promptAgentService.control(sessionId, 'answer', undefined, { runId: request.runId, requestId: request.requestId, answers });
    answeredQuestionsRef.current.add(questionKey(request));
    questionDraftsRef.current.delete(questionKey(request));
    if (questionSessionRef.current !== sessionId) return;
    setTaskSnapshot(previous => previous.runId === request.runId ? { ...previous, status: previous.status === 'waiting_user_input' ? 'running' : previous.status, pendingQuestions: previous.pendingQuestions?.filter(item => item.requestId !== request.requestId) } : previous);
  };
  const stopTask = async () => { if (running) interruptGeneration(); try { await promptAgentService.control(activeSessionId, 'abort'); } catch (error) { reportControlError(error); } };
  const openAgentSettings = () => window.dispatchEvent(new CustomEvent('nai-open-global-settings', { detail: { section: 'agent' } }));
  const loadEarlierMessages = () => {
    const element = scrollRef.current;
    if (!element || visibleMessageCount >= messages.length || earlierMessageScrollRef.current) return;
    earlierMessageScrollRef.current = { height: element.scrollHeight, top: element.scrollTop };
    followBottomRef.current = false;
    setFollowingBottom(false);
    setVisibleMessageCount(count => Math.min(messages.length, count + 60));
  };
  const countAttachments = (list: readonly AgentAttachment[], kind: 'image' | 'text') => list.filter(item => item.kind === kind).length;
  const addAttachments = async (files: FileList | readonly File[] | null) => {
    if (!files || attachmentLoadingRef.current || !sessionReady || running) return;
    const session = activeSessionId; const next = [...attachments]; const errors: string[] = [];
    attachmentLoadingRef.current = true; setAttachmentBusy(true); setAttachmentError('');
    try {
      for (const file of Array.from(files)) {
        const image = isImageFile(file);
        if (image && !supportsImages) { errors.push(`${file.name}：当前模型不支持图片输入`); continue; }
        if (image && countAttachments(next, 'image') >= MAX_IMAGE_ATTACHMENTS) { errors.push(`${file.name}：最多 ${MAX_IMAGE_ATTACHMENTS} 张图片`); continue; }
        if (!image && countAttachments(next, 'text') >= MAX_TEXT_ATTACHMENTS) { errors.push(`${file.name}：最多 ${MAX_TEXT_ATTACHMENTS} 个文字文件`); continue; }
        try { next.push(await prepareAgentFile(file)); }
        catch (error) { errors.push(`${file.name}：${error instanceof Error ? error.message : '文件处理失败'}`); }
      }
      if (composerSessionRef.current === session && uiActiveRef.current) { setAttachments(next); setAttachmentError(errors.join('；')); }
    } finally { attachmentLoadingRef.current = false; setAttachmentBusy(false); }
  };
  messageActionsRef.current = {
    loadEarlier: loadEarlierMessages,
    copy: message => { void copyMessage(message.id, message.text).catch(reportControlError); },
    edit: message => {
      // 附件正文不回到输入框：还原成附件 chip，原话保持可编辑。
      const stripped = stripAgentAttachmentText(message.text);
      const restored: AgentTextAttachment[] = splitAgentAttachmentSegments(message.text).flatMap(segment => segment.type !== 'attachment' ? [] : [{
        kind: 'text' as const, data: '' as const, mimeType: 'text/plain', name: segment.name, bytes: segment.text.length, text: segment.text, note: '文本文件',
      }]);
      setEditingMessageId(message.id);
      setInput(stripped);
      setAttachments(previous => [...previous.filter(item => item.kind === 'image'), ...restored]);
      setCharacterReferences((message.characterReferences || []).filter(reference => stripped.includes(`@${reference.name}`)));
      setReferenceLimitNotice('');
      setMention(null);
    },
    retry: () => { void run('', 'retry'); },
    resume: () => { void run(t('继续处理'), 'resume'); },
    promptChange: async (change, direction) => {
      if (running) return;
      if (direction === 'save') { await savePromptChange(change, activeSessionId); return; }
      if (direction === 'apply') {
        const draft = applyAgentPromptChange(currentDraftRef.current, change, 'apply');
        await currentPropsRef.current.onFinalDraft(draft, false, recordPromptApplication(change, activeSessionId), saveBeforePromptApplication(activeSessionId, 'before_apply', change.id));
      } else {
        await currentPropsRef.current.onPromptChange(change, direction, saveBeforePromptApplication(activeSessionId, 'before_restore', change.id));
        await savePromptChange({ ...change, status: direction === 'undo' ? 'undone' : 'applied' }, activeSessionId);
      }
    },
  };

  return createPortal(<div aria-hidden={!props.open} inert={!props.open || undefined} className={`agent-overlay pointer-events-none fixed inset-0 z-[1100] ${visualOpen ? 'agent-overlay--open' : 'agent-overlay--closed'}`}>
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={docked ? undefined : 'true'}
      aria-label={t("助手控制面板")}
      data-agent-surface
      onTransitionEnd={event => {
        if (event.target === event.currentTarget && event.propertyName === 'transform') endSidebarTransition();
      }}
      className="agent-theme appearance-panel agent-panel pointer-events-auto absolute flex overflow-hidden border-gray-200 bg-gray-50 shadow-2xl dark:border-gray-800 dark:bg-gray-950"
      style={{ '--agent-mobile-height': `${mobileHeight}dvh`, '--agent-width': `${panelWidth}px` } as React.CSSProperties}
    >
    <button type="button" aria-label={t("调整助手宽度")} onPointerDown={startDesktopResize} className="agent-resize-handle-desktop" />
    {!showSessions && <button type="button" aria-label={t("调整助手高度")} onPointerDown={startMobileResize} className="agent-resize-handle-mobile"><span /></button>}
    {showSessions && <button type="button" aria-label={t("关闭会话列表")} onClick={() => { setShowSessions(false); setSessionMenuId(''); }} className="absolute inset-0 z-10 bg-black/35" />}
    <aside aria-label={t("助手会话历史")} className={`appearance-panel appearance-overlay ${showSessions ? 'translate-x-0' : '-translate-x-full'} absolute inset-y-0 left-0 z-20 flex w-[min(82%,19rem)] flex-col border-r border-gray-200 bg-white pt-[env(safe-area-inset-top)] shadow-2xl transition-transform dark:border-gray-800 dark:bg-gray-900`}>
      <div className="flex h-14 items-center gap-2 border-b border-gray-100 px-3 dark:border-gray-800">
        <b className="min-w-0 flex-1 truncate text-sm dark:text-white">{t("助手对话")}</b>
        <button type="button" onClick={() => void createSession()} disabled={running || compacting || busySessionAction} className="mobile-touch flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-700 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 text-white shadow-sm shadow-indigo-500/20 disabled:opacity-40" aria-label={t("新建对话")} title={t("新建对话")}><Plus className="h-5 w-5" /></button>
        <button type="button" onClick={() => { setShowSessions(false); setSessionMenuId(''); }} className="mobile-touch flex h-9 w-9 items-center justify-center rounded-xl text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200" aria-label={t("关闭会话列表")} title={t("关闭")}><X className="h-5 w-5" /></button>
      </div>
      <div className="px-2 py-2"><input value={sessionSearch} onChange={event => setSessionSearch(event.target.value)} placeholder={t("搜索对话")} className={`${TOOLBAR_FIELD_CLASS} !mt-0 text-xs placeholder:text-gray-400 dark:placeholder:text-gray-600`} /></div>
      <div className="relative flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {!sessionsLoaded && sessionsLoadError ? <div role="alert" className="py-6 text-center text-xs text-red-600 dark:text-red-400">
          <p>{t(sessionsLoadError)}</p>
          <button type="button" onClick={() => { void refreshSessions().catch(() => {}); }} className="mobile-touch mt-3 rounded-lg px-3 py-2 font-bold text-indigo-600 underline dark:text-indigo-300">{t('重试')}</button>
        </div> : !sessionsLoaded || sessionsLoading ? <InlineSpinner label={t('正在加载对话…')} className="py-8 text-xs" /> : <>
        {sessions.filter(session => (session.title || '').toLowerCase().includes(sessionSearch.trim().toLowerCase())).length === 0 ? (
          <div className="py-8 text-center text-xs text-gray-400">{t("没有找到匹配的对话")}</div>
        ) : sessions.filter(session => (session.title || '').toLowerCase().includes(sessionSearch.trim().toLowerCase())).map(session => <div key={session.id} className={`group relative min-h-[4.75rem] rounded-xl border ${session.id === activeSessionId ? 'border-indigo-300 bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/30' : 'border-transparent hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
          {editingSessionId === session.id ? <form onSubmit={event => { event.preventDefault(); void saveSessionTitle(session); }} className="flex min-h-[4.75rem] items-center px-2 pr-12"><input autoFocus value={editingTitle} onChange={event => setEditingTitle(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setEditingSessionId(''); } }} onBlur={() => void saveSessionTitle(session)} className="h-9 min-w-0 flex-1 rounded-lg border border-indigo-300 bg-white px-2 text-xs text-gray-800 outline-none dark:bg-gray-950 dark:text-gray-100" /></form> : <button type="button" disabled={(running || compactRequestPending) && session.id !== activeSessionId} onClick={() => { if (!running && !compactRequestPending) { selectSession(session); setShowSessions(false); setSessionMenuId(''); } }} className="block min-h-[4.75rem] w-full py-2 pl-3 pr-12 text-left">
            <span className="block truncate text-sm font-bold text-gray-800 dark:text-gray-100">{session.title}</span>
            <span className="mt-0.5 block truncate text-micro text-gray-400">{t("{0} · {1} 轮 · {2}", [displayModelName(session.model), session.messageCount || 0, new Date(session.updatedAt).toLocaleString(getLanguage(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })])}</span>
            <span className="mt-1 flex items-center gap-1.5 text-mini font-bold">{session.running ? <span className="text-indigo-600">{t("工作中")}</span> : session.taskStatus === 'interrupted' ? <span className="text-amber-600">{t("上次中断")}</span> : session.taskStatus === 'failed' ? <span className="text-red-500">{t("上次失败")}</span> : <span className="text-emerald-700 dark:text-emerald-400">{t("就绪")}</span>}</span>
          </button>}
          <button type="button" data-session-menu onClick={() => setSessionMenuId(value => value === session.id ? '' : session.id)} className="mobile-touch absolute right-1 top-1/2 flex -translate-y-1/2 items-center justify-center rounded-lg text-gray-400 hover:bg-white/70 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200" aria-label={t("会话操作")} title={t("会话操作")}><MoreVertical className="h-4 w-4" /></button>
          {sessionMenuId === session.id && <div data-session-menu className="appearance-panel appearance-overlay absolute right-1 top-[calc(50%+1.45rem)] z-30 w-28 overflow-hidden rounded-xl border border-gray-200 bg-white p-1 shadow-xl ring-1 ring-black/5 dark:border-gray-700 dark:bg-gray-900">
            <button type="button" onClick={() => { setSessionMenuId(''); setEditingSessionId(session.id); setEditingTitle(session.title); }} disabled={running || compacting} className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"><Pencil className="h-3.5 w-3.5" />{t("重命名")}</button>
            <button type="button" onClick={() => { setSessionMenuId(''); void deleteSession(session); }} disabled={running || compacting || sessions.length <= 1} className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-30 dark:text-rose-400 dark:hover:bg-rose-950/30"><Trash2 className="h-3.5 w-3.5 text-rose-500" />{t("删除")}</button>
          </div>}
        </div>)}
        </>}
      </div>
    </aside>

    <section className="relative flex min-w-0 flex-1 flex-col">
      {(taskSnapshot.pending || []).filter(item => !item.approved).map(item => <div key={item.requestId} className="flex flex-wrap items-center gap-2 border-b border-amber-200 p-2 text-xs dark:border-amber-900 dark:text-gray-300"><span className="min-w-0 flex-1">{t("任务等待你确认：{0}", [item.operation.action])}</span><button type="button" className="mobile-touch px-2 text-indigo-600 dark:text-indigo-300" onClick={() => handleConfirmedAction({ type: 'action', action: item.operation.action === 'request_generation' ? { kind: 'request_generation', patch: { requestId: item.requestId, reason: '接续上次请求', count: item.operation.payload.count as number | undefined, placement: item.operation.payload.placement as 'end' | 'next' | undefined } } : { kind: 'request_project_action', patch: { ...item.operation, requestId: item.requestId, title: '接续项目操作？', consequence: JSON.stringify(item.operation) } }, draft: item.operation.payload.draft as PromptAgentDraft | undefined })}>{t("查看并决定")}</button></div>)}
      {/* 顶栏与状态栏合流为单行（节省约 36px 空间） */}
      <header className="appearance-group border-b border-gray-200 bg-white pt-[env(safe-area-inset-top)] dark:border-gray-800 dark:bg-gray-900">
        <div className="flex h-12 items-center gap-1 px-2 md:px-3">
          <button type="button" onClick={requestClose} className="mobile-touch flex h-9 w-9 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800" aria-label={t("返回")} title={t("返回")}><ArrowLeft className="h-5 w-5" /></button>
          <button type="button" onClick={() => { setShowSessions(true); setShowModelMenu(false); setShowMoreMenu(false); }} className="mobile-touch flex h-9 w-9 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800" aria-label={t("会话列表")} title={t("会话列表")}><List className="h-5 w-5" /></button>

          {/* 标题与执行状态圆点合流 */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  running
                    ? 'animate-pulse bg-indigo-500'
                    : !sessionReady
                      ? modelsLoaded ? 'bg-amber-500' : 'animate-pulse bg-gray-400'
                      : editingMessageId
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                }`}
                title={t(executionStatus)}
              />
              <h2 className="truncate text-sm font-black text-gray-900 dark:text-white">
                {activeSession?.title || t("创作助手")}
              </h2>
            </div>
            {running && <div className="flex min-w-0 items-center gap-1.5 truncate text-micro text-gray-500"><span className="truncate font-bold text-indigo-600 dark:text-indigo-400">{t(executionStatus)}</span></div>}
          </div>

          {/* 会话工具收进现有聊天菜单，不占用输入区。 */}
          <div ref={moreMenuRef} className="relative flex items-center">
            <button aria-pressed={Boolean(showMoreMenu)}
              type="button"
              onClick={() => setShowMoreMenu(value => { const next = !value; if (next) setShowModelMenu(false); return next; })}
              className={`appearance-group mobile-touch flex h-9 w-9 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800 ${showMoreMenu ? 'bg-gray-100 dark:bg-gray-800' : ''}`}
              aria-label={t("更多会话操作")}
              title={t("更多会话操作")}
            >
              <MoreVertical className="h-5 w-5" />
            </button>
            {showMoreMenu && (
              <div className="appearance-panel appearance-overlay absolute right-0 top-11 z-30 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-gray-200 bg-white p-1.5 shadow-2xl dark:border-gray-700 dark:bg-gray-900">
                <div className="border-b border-gray-100 p-3 dark:border-gray-800"><AgentChatDisplayOptions /></div><div className="hidden border-b border-gray-100 px-3 py-2 md:block dark:border-gray-800"><p className="mb-2 text-xs text-gray-500">{t("面板宽度")}</p><div className="grid grid-cols-3 gap-1">{[{ label: '窄', width: 440 }, { label: '标准', width: 540 }, { label: '宽', width: 680 }].map(item => <button aria-pressed={Boolean(Math.abs(panelWidth - item.width) < 30)} key={item.width} type="button" onClick={() => choosePanelWidth(item.width)} className={`appearance-group min-h-8 rounded-lg text-xs ${Math.abs(panelWidth - item.width) < 30 ? 'bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100' : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'}`}>{t(item.label)}</button>)}</div></div>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    void exportAuditLog();
                  }}
                  disabled={exportingLog || !activeSessionId}
                  className="flex h-9 w-full items-center gap-2 rounded-xl px-2.5 text-left text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
                  aria-label={t("导出本会话助手日志")}
                >
                  <Download className="h-4 w-4 text-gray-400" />
                  <span>{exportingLog ? t("正在导出…") : t("导出会话日志")}</span>
                </button>
                <button type="button" onClick={() => { setShowMoreMenu(false); void compactContext(); }} disabled={!canCompact} className="mobile-touch flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 text-left text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800" aria-label={t("压缩上下文")}>
                  <Minimize2 className="h-4 w-4 shrink-0 text-gray-400" /><span>{t(compacting ? '正在压缩上下文…' : '压缩上下文')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    void reset();
                  }}
                  disabled={!sessionReady || running || compacting || !messages.length}
                  className="flex h-9 w-full items-center gap-2 rounded-xl px-2.5 text-left text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-30 dark:text-rose-400 dark:hover:bg-rose-950/30"
                  aria-label={t("清空对话")}
                >
                  <Trash2 className="h-4 w-4 text-rose-500" />
                  <span>{t("清空当前对话")}</span>
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 px-3 pb-2 text-micro text-gray-500 dark:text-gray-400">
          <span aria-live="polite" className="min-w-0 truncate">{t("已读取：{0}{1}", [pageRead?.title || t("页面尚未就绪"), pageRead?.capturedAt ? ` · ${new Date(pageRead.capturedAt).toLocaleTimeString(getLanguage(), { hour: '2-digit', minute: '2-digit' })}` : ''])}</span>
          {currentAgentMode === 'cartoonist' ? (
            <span className="flex flex-none items-center gap-0.5 whitespace-nowrap rounded-full border border-indigo-500/20 bg-indigo-500/10 py-0.5 pl-2 pr-1 text-[11px] leading-4 text-indigo-500 dark:text-indigo-300">
              <span>{t('漫画家模式')}</span>
              <button type="button" onClick={() => void updateSessionAgentMode('default')} disabled={modeSwitchDisabled} className="flex h-4 w-4 flex-none items-center justify-center rounded-full text-indigo-400 transition-colors hover:bg-indigo-500/15 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-indigo-300 dark:hover:bg-indigo-400/15 dark:hover:text-indigo-100" title={t('退出漫画家模式')} aria-label={t('退出漫画家模式')}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ) : activeView === 'comic' ? (
            <button type="button" onClick={() => void updateSessionAgentMode('cartoonist')} disabled={modeSwitchDisabled} title={t('切换到漫画家模式')} className="flex-none whitespace-nowrap rounded-full border border-gray-200/80 px-1.5 py-0.5 text-[11px] leading-4 text-gray-400 transition-colors hover:border-indigo-400/40 hover:text-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-500 dark:hover:border-indigo-500/40 dark:hover:text-indigo-300">
              {t('进入漫画家')}
            </button>
          ) : null}
        </div>
      </header>
      {(compacting || compactionNotice || slashNotice) && <div role="status" className={`absolute right-3 top-[calc(3.25rem+env(safe-area-inset-top))] z-40 max-w-[min(28rem,calc(100%-1.5rem))] rounded-lg px-2 py-1 text-micro font-bold shadow ${compactionNotice?.error ? 'bg-red-50 text-red-600 dark:bg-red-950/80 dark:text-red-300' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}>{t(compacting ? '正在压缩上下文…' : compactionNotice?.text || slashNotice)}</div>}

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col overflow-hidden">
        <div ref={scrollRef} onScroll={event => { const element = event.currentTarget; const next = element.scrollHeight - element.scrollTop - element.clientHeight < 80; followBottomRef.current = next; setFollowingBottom(next); if (!forceBottomAfterLoadRef.current && element.scrollTop <= 48 && visibleMessageCount < messages.length) messageActionsRef.current.loadEarlier(); }} className="relative flex-1 space-y-6 overflow-y-auto px-4 py-5 md:px-6">
          {messages.length === 0 && <div className="my-8 text-center">
            {currentAgentMode === 'cartoonist' ? (
              <ComicArtistActions comic={activeView === 'comic' ? comicSnapshot : null} disabled={!sessionReady || running || compacting || agentModeSaving}
                onFill={fillComicAction} />
            ) : <><div className="appearance-group mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200"><Bot className="h-7 w-7" /></div><h3 className="mt-4 text-lg font-black dark:text-white">{t("告诉我你想在项目里做什么")}</h3><div className="mx-auto mt-5 grid max-w-lg gap-2 sm:grid-cols-2">{['查看最后一张图并改进动作', '检查整个项目的资料情况', '设计角色并调整实验室', '看看我的本地图片目录'].map(value => <button key={value} type="button" disabled={!sessionReady} onClick={() => void run(value)} className="mobile-touch rounded-xl border border-gray-200 px-3 py-2 text-xs text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-900">{value}</button>)}</div></>}
            {!sessionReady && !sessionInitError && (modelUnavailable ? <p className="mt-1 text-sm text-gray-500">{t("请接入模型")}</p> : <InlineSpinner label={t("正在加载对话…")} className="mt-1 text-sm" />)}
          </div>}
          {!sessionReady && sessionInitError && <div className="text-center">
            <p className="mt-1 text-sm text-gray-500">{t(sessionInitError)}</p>
            <button type="button" onClick={() => { setSessionInitError(''); void Promise.all([refreshSessions(), promptAgentService.getAvailableModels().then(items => { setModels(items); setModelsLoaded(true); })]).catch(() => setSessionInitError('无法连接助手服务，请确认本地服务正在运行')); }} className="appearance-group mobile-touch mt-3 rounded-xl border border-indigo-300 bg-white px-4 py-2 text-xs font-bold text-indigo-600 hover:bg-indigo-50 dark:border-indigo-800 dark:bg-gray-900 dark:text-indigo-300">{t("重试")}</button>
          </div>}
          <AgentMessageList
            messages={messages}
            visibleMessageCount={visibleMessageCount}
            running={running}
            copiedMessageId={copiedMessageId}
            displayPreferences={displayPreferences}
            onCopy={message => messageActionsRef.current.copy(message)}
            onEdit={message => messageActionsRef.current.edit(message)}
            onRetry={() => messageActionsRef.current.retry()}
            onResume={() => messageActionsRef.current.resume()}
            onPromptChange={(change, direction) => messageActionsRef.current.promptChange(change, direction)}
            onMediaReady={() => { if (followBottomRef.current) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'auto' }); }}
          />
          {isAgentTaskRunning(taskSnapshot.status) && taskSnapshot.pendingQuestions?.map(request => <AgentUserQuestionCard key={`${activeSessionId}:${questionKey(request)}`} request={request} initialDraft={questionDraftsRef.current.get(questionKey(request))} onDraftChange={draft => questionDraftsRef.current.set(questionKey(request), draft)} onAnswer={answers => answerQuestion(request, answers)} />)}
          {!followingBottom && <button type="button" onClick={() => { followBottomRef.current = true; setFollowingBottom(true); scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: appearanceScrollBehavior() }); }} className="appearance-surface sticky bottom-2 mx-auto flex items-center gap-1 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-md transition-colors hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:text-gray-100"><ArrowDown className="h-3.5 w-3.5" />{t("回到底部")}</button>}
        </div>
        {messages.length > 0 && activeView === 'comic' && currentAgentMode === 'cartoonist'
          && !editingMessageId && sessionReady && !running && !compacting && (
            <ComicArtistActions compact comic={comicSnapshot} disabled={agentModeSaving} onFill={fillComicAction} />
          )}
          <div onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }} onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); void addAttachments(event.dataTransfer.files); } }} className="appearance-surface relative mx-3 mb-3 rounded-2xl border border-gray-200 bg-gray-50/60 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] focus-within:border-gray-400 dark:border-gray-700 dark:bg-gray-900/80 dark:focus-within:border-gray-500 md:mx-5" aria-busy={!sessionReady}>
          {editingMessageId && !running && <div className="mb-2 flex items-center rounded-xl bg-amber-50 px-3 py-1.5 text-meta text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"><b>{t("正在编辑旧消息")}</b><span className="ml-1">{t("发送后将替换后续回答")}</span><span className="flex-1" /><button type="button" onClick={() => { setEditingMessageId(''); setInput(''); setCharacterReferences([]); setMention(null); setReferenceLimitNotice(''); }} className="font-bold">{t("取消")}</button></div>}
          {attachmentBusy && <p role="status" className="pointer-events-none absolute bottom-full right-2 z-20 mb-1 rounded-lg bg-gray-100 px-2 py-1 text-micro font-bold text-gray-700 shadow dark:bg-gray-800 dark:text-gray-200">{t("正在处理图片副本…")}</p>}
          {attachmentError && <p role="alert" className="pointer-events-none absolute bottom-full left-2 z-20 mb-1 rounded-lg bg-red-50 px-2 py-1 text-micro font-bold text-red-600 shadow dark:bg-red-950/40 dark:text-red-300">{attachmentError}</p>}
          {showSlashCommand && <div id={commandListId} role="listbox" aria-label={t('助手命令')} className="appearance-panel appearance-overlay absolute inset-x-0 bottom-full z-20 mb-2 max-w-full overflow-hidden rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg dark:border-gray-700 dark:bg-gray-900">
            {matchedSlashCommands.map(command => {
              const disabled = command.id === 'compact'
                ? !canCompact
                : !sessionReady || running || compacting || agentModeSaving || !sessionsLoaded;
              return <button key={command.id} id={`${commandListId}-${command.id}`} type="button" role="option" aria-selected={activeSlashCommand?.id === command.id} aria-disabled={disabled} disabled={disabled} tabIndex={-1} onPointerDown={event => event.preventDefault()} onClick={() => executeSlashCommand(command.id)} className="mobile-touch flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-left text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"><span className="shrink-0 font-mono">{command.display}</span><span className="min-w-0 truncate">{t(command.labelKey)}</span></button>;
            })}
          </div>}
          {showMentionList && <div id={mentionListId} role="listbox" aria-label={t('引用角色库角色')} className="appearance-panel appearance-overlay absolute inset-x-0 bottom-full z-20 mb-2 max-h-72 max-w-full overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg dark:border-gray-700 dark:bg-gray-900">
            <p className="px-2 py-1 text-micro text-gray-500 dark:text-gray-400">{mentionLoading ? t('正在搜索角色…') : t('角色库 · 最多引用 {0} 个', [referenceLimit])}</p>
            {mentionOptions.map((option, index) => (
              <button key={`${option.source}:${option.tag || option.name}:${index}`} id={`${mentionListId}-${index}`} type="button" role="option" aria-label={`@${option.name}`} aria-selected={index === mentionActive} tabIndex={-1} onPointerDown={event => event.preventDefault()} onMouseEnter={() => setMentionActive(index)} onClick={() => chooseMention(option)} className={`mobile-touch flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left ${index === mentionActive ? 'bg-indigo-50 dark:bg-indigo-950/40' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-xs font-semibold text-gray-800 dark:text-gray-100">@{mentionHighlight(option.name, mention?.query || '')}</span>
                  {option.detail && <span className="truncate text-micro text-gray-500 dark:text-gray-400">{mentionHighlight(option.detail, mention?.query || '')}</span>}
                </span>
                <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-micro text-gray-600 dark:bg-gray-800 dark:text-gray-300">{option.source === 'custom' ? t('自定义') : t('角色库')}</span>
              </button>
            ))}
            {!mentionLoading && mentionOptions.length === 0 && <p className="px-2 py-2 text-xs text-gray-500 dark:text-gray-400">{t('没有匹配的角色；可以继续输入角色名。')}</p>}
          </div>}
          {!!attachments.length && <p className="mb-2 text-micro text-gray-500">{t("随本条消息发送给 {0}", [`${activeModel?.provider}/${activeModel?.id}`])}</p>}
          {!!attachments.length && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {attachments.map((attachment, index) => (
                <span key={`${attachment.name}-${index}`} title={attachment.kind === 'text' ? `${attachment.note} · ${attachment.bytes.toLocaleString(getLanguage())} 字符` : attachment.mimeType} className={`flex max-w-48 items-center gap-1.5 rounded-full py-1 pl-2.5 pr-1.5 text-micro ${attachment.kind === 'text' ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-200' : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200'}`}>
                  <span className="truncate">{attachment.name}</span>
                  <span className="shrink-0 opacity-60">{attachment.kind === 'text' ? t('文字') : t('图片')}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments(previous => previous.filter((_, itemIndex) => itemIndex !== index))}
                    className="flex h-4 w-4 items-center justify-center rounded-full text-indigo-400 hover:bg-indigo-200/60 hover:text-rose-600 dark:hover:bg-indigo-900 dark:hover:text-rose-300"
                    aria-label={t("移除附件 {0}", [attachment.name])}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          {!!characterReferences.length && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {characterReferences.map((reference, index) => (
                <span key={`${reference.source}:${reference.tag || reference.name}:${index}`} className="flex max-w-48 items-center gap-1.5 rounded-full bg-emerald-50 py-1 pl-2.5 pr-1.5 text-micro text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <span className="truncate" title={reference.tag || reference.name}>@{reference.name}</span>
                  <button
                    type="button"
                    onClick={() => setCharacterReferences(previous => previous.filter((_, itemIndex) => itemIndex !== index))}
                    className="flex h-4 w-4 items-center justify-center rounded-full text-emerald-500 hover:bg-emerald-200/60 hover:text-rose-600 dark:hover:bg-emerald-900 dark:hover:text-rose-300"
                    aria-label={t("移除引用角色 {0}", [reference.name])}
                  >
                    ×
                  </button>
                </span>
              ))}
              {!!referenceLimitNotice && characterReferences.length >= referenceLimit && <p role="alert" className="w-full text-micro text-amber-600 dark:text-amber-400">{referenceLimitNotice}</p>}
              {characterReferences.length > referenceLimit && <p className="w-full text-micro text-amber-600 dark:text-amber-400">{t('超出上限，仅保留前 {0} 个角色', [referenceLimit])}</p>}
            </div>
          )}
          <textarea onPaste={event => { const files = Array.from(event.clipboardData.files); if (files.length) { event.preventDefault(); void addAttachments(files); return; } if (!sessionReady || running || attachmentLoadingRef.current) return; const pasted = event.clipboardData.getData('text/plain'); if (!pasted || !pasted.trim()) return; const target = event.currentTarget; const selectionLength = Math.max(0, (target.selectionEnd ?? 0) - (target.selectionStart ?? 0)); const projectedLength = input.length - selectionLength + pasted.length; if (pasted.length >= AUTO_ATTACH_PASTE_CHARS || projectedLength > AUTO_ATTACH_TOTAL_CHARS) { event.preventDefault(); void addAttachments([new File([pasted], nextPastedTextFileName(attachments), { type: 'text/markdown' })]); } }} aria-label={t("任务要求")} ref={inputRef} value={input} disabled={!sessionReady} aria-autocomplete="list" aria-controls={showMentionList ? mentionListId : showSlashCommand ? commandListId : undefined} aria-haspopup="listbox" aria-activedescendant={showMentionList && mentionOptions.length ? `${mentionListId}-${Math.min(mentionActive, mentionOptions.length - 1)}` : showSlashCommand ? `${commandListId}-${activeSlashCommand?.id || 'compact'}` : undefined} onFocus={() => { setSlashDismissed(false); }} onBlur={() => { setSlashDismissed(true); setMention(null); }} onSelect={event => syncMention(event.currentTarget.value, event.currentTarget.selectionStart ?? 0)} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onChange={event => { const next = event.target.value; setInput(next); setSlashDismissed(false); setSlashActive(0); syncMention(next, event.target.selectionStart ?? next.length); if (!(event.nativeEvent as InputEvent).isComposing && !composing) setCharacterReferences(previous => previous.filter(reference => next.includes(`@${reference.name}`))); }} onKeyDown={handleComposerKeyDown} rows={1} placeholder={!sessionReady ? modelsLoaded ? t("先接入或选择模型服务…") : t("正在加载对话…") : running ? t("排队输入下一条…") : editingMessageId ? t("修改这条消息后重新发送…") : t("输入指令（/ 命令，@ 角色）…")} className="agent-composer-input min-h-12 w-full min-w-0 resize-none bg-transparent px-1 py-2 text-sm leading-6 text-gray-900 outline-none placeholder:text-gray-400 disabled:cursor-wait disabled:opacity-55 dark:text-gray-100 dark:placeholder:text-gray-500" />
          <div className="mt-1 flex min-w-0 items-center gap-2">
            <label title={!sessionReady ? t("请配置或选择模型服务") : attachmentsFull ? t("附件已满，先移除再添加") : t("添加图片或文字文件")} aria-disabled={!sessionReady || running || attachmentBusy || attachmentsFull} className={'flex h-9 w-9 flex-none items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 ' + (sessionReady && !running && !attachmentsFull ? 'cursor-pointer hover:bg-gray-200/60 dark:hover:bg-gray-800' : 'cursor-not-allowed opacity-35')}><ImagePlus className="h-[18px] w-[18px]" /><input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/svg+xml,application/pdf,text/*,.md,.json,.csv,.log,.yaml,.yml,.docx,.xlsx,.pptx" multiple hidden aria-label={t("选择图片或文字文件")} onChange={event => { void addAttachments(event.target.files); event.currentTarget.value = ''; }} disabled={!sessionReady || running || attachmentBusy || attachmentsFull} /></label>
            <AgentPermissionSelect disabled={running || compacting} />
            <AgentModelControl key={activeSessionId} models={models} activeModel={activeModel} thinkingLevels={availableThinkingLevels} thinkingLevel={selectedThinkingLevel} contextUsage={getAgentContextUsage(messages, activeModel, activeSession?.context)} open={showModelMenu} disabled={!props.open || running || compacting || !activeSessionId || !activeSession} onOpenChange={changeModelMenu} onModelChange={updateSessionModel} onThinkingChange={updateThinkingLevel} onBusyChange={setModelChanging} onConfigure={openAgentSettings} />
            {(running || compactRequestPending) && <button type="button" onClick={() => void stopTask()} className="agent-composer-action flex items-center justify-center rounded-full" aria-label={t("停止")} title={t("停止任务；已完成的修改不会撤销")}><Square className="h-3.5 w-3.5 fill-current" /></button>}
            {!running && !compactRequestPending && <button type="button" onClick={() => void run()} disabled={!sessionReady || compacting || modelChanging || attachmentBusy || (!input.trim() && !attachments.length)} className="agent-composer-action flex items-center justify-center rounded-full disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400 dark:disabled:bg-gray-800 dark:disabled:text-gray-600" aria-label={!sessionReady ? modelsLoaded ? t("请配置或选择模型服务") : t("正在加载对话") : editingMessageId ? t("重新发送") : t("执行")} title={t("发送 · Enter；换行 · Shift+Enter")}><ArrowUp className="h-[18px] w-[18px]" /></button>}
          </div>
        </div>
      </main>
    </section>
    </div>
  </div>, document.body);
};

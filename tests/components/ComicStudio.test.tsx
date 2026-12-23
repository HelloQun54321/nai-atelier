// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';
import { ComicStudio } from '../../components/comic/ComicStudio';
import { promptAgentService } from '../../services/promptAgent';
import { executeAgentClientOperation, executeAgentCommand, getAgentCommands } from '../../services/agentCommands';
import * as comicAssets from '../../services/comic/comicAssets';
import * as comicExporter from '../../services/comic/comicExporter';
import * as fileDownload from '../../services/fileDownload';
import * as generationSeries from '../../services/generationSeries';
import * as naiKeyPool from '../../services/naiKeyPool';
import * as naiService from '../../services/naiService';
import {
  broadcastComicCrossTabEvent,
  comicBookshelfService,
  readLocalBookshelfCache,
  type ComicCrossTabEvent,
} from '../../services/comic/comicBookshelfService';
import * as comicBookshelfServiceModule from '../../services/comic/comicBookshelfService';
import { createComicBook } from '../../services/comic/comicBookshelf';
import { createGuidePanelsFromTemplate, createInitialComicDraft, rectToPolygon } from '../../services/comic/comicGeometry';
import {
  loadComicTemplateLibraryPrefs,
  loadCustomComicTemplates,
  saveCustomComicTemplate,
} from '../../services/comic/comicCustomTemplates';
import { saveComicDraft } from '../../services/comic/comicStorage';
import { getGuidePanelPolygon } from '../../services/comic/comicLayoutTemplateRenderer';
import type { PromptChain } from '../../types';

const mockChains: PromptChain[] = [
  {
    id: 'style-1',
    userId: 'owner',
    type: 'style',
    name: '清透日漫风',
    description: '',
    tags: [],
    basePrompt: 'artist:example, anime coloring, crisp lineart',
    negativePrompt: 'lowres, bad anatomy',
    modules: [],
    params: { width: 832, height: 1216, steps: 23, scale: 5, sampler: 'k_euler_ancestral' },
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: 'char-1',
    userId: 'owner',
    type: 'character',
    name: '银发女主',
    description: '',
    tags: [],
    basePrompt: '1girl, silver hair, twintails, sailor uniform',
    negativePrompt: '',
    modules: [],
    params: { width: 832, height: 1216, steps: 23, scale: 5, sampler: 'k_euler_ancestral' },
    createdAt: 1,
    updatedAt: 1,
  },
];

describe('ComicStudio Phase 1 redesigned 4-block workbench', () => {
  beforeEach(() => {
    localStorage.clear();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      clearRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const renderStudio = (props: { forceEmptySeed?: boolean; onForceEmptySeedChange?: (enabled: boolean) => void; strict?: boolean } = {}) => {
    const notify = vi.fn();
    const { strict, ...studioProps } = props;
    const tree = (
      <ConfirmDialogProvider>
        <ComicStudio chains={mockChains} notify={notify} {...studioProps} />
      </ConfirmDialogProvider>
    );
    render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
    return { notify };
  };

  it('switches P02 to P01 with the page strip closed and preserves edits during a rapid round trip', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({ ok: true, book, syncedToServer: true }));
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      bookId: string; pageId: string; pageNumber: number; texts: { text: string }[];
    }>;
    const go = (args: Record<string, unknown>) => executeAgentClientOperation({
      action: 'command', command: 'switch_comic_page', permissionMode: 'read_only', args,
    });
    const letter = (pageId: string, text: string) => executeAgentCommand('apply_comic_layout', {
      pageId, items: [{ kind: 'text', x: 0.5, y: 0.5, text }],
    }, false);
    const first = await read();
    fireEvent.click(within(screen.getByLabelText('作品组漫画列表')).getByRole('button', { name: '新建页' }));
    const second = await read();
    expect(second.pageNumber).toBe(2);
    expect(screen.getByRole('button', { name: '切换到 P02' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: '收起漫画页条' }));
    await letter(second.pageId, '第二页对白');
    expect((await go({ pageNumber: 1 })).result).toMatchObject({ bookId: first.bookId, pageId: first.pageId, pageNumber: 1, pageCount: 2 });
    expect(await read()).toMatchObject({ pageId: first.pageId, texts: [] });
    await expect(letter(second.pageId, '错误目标')).rejects.toThrow('切换');
    for (const args of [{}, { pageNumber: 0 }, { pageNumber: 3 }, { pageId: 'missing' }, { pageNumber: 2, pageId: first.pageId }, { pageNumber: 2, bookId: 'other' }]) {
      await expect(go(args)).rejects.toThrow();
    }
    await letter(first.pageId, '第一页对白');
    await go({ pageId: second.pageId });
    expect(await read()).toMatchObject({ pageNumber: 2, texts: [{ text: '第二页对白' }] });
    await go({ pageNumber: 1 });
    expect(await read()).toMatchObject({ pageNumber: 1, texts: [{ text: '第一页对白' }] });
  });

  it('lets either assistant session switch templates and address the same prompt editors by panel ID', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', { templates: true }, true) as Promise<{
      pageId: string; creationMode: string; templates: { id: string }[]; panels: { id: string }[];
    }>;
    const { pageId, templates } = await read();
    expect(templates).toContainEqual(expect.objectContaining({ id: 'two-horizontal' }));
    const apply = (args: Record<string, unknown>) => executeAgentCommand('apply_comic_template', { pageId, ...args }, false);
    const edit = (args: Record<string, unknown>, readOnly = false) => executeAgentCommand('edit_comic_panel', { pageId, ...args }, readOnly);
    await apply({ templateId: 'two-horizontal', mode: 'manual' });
    const { panels } = await read();
    expect(panels).toHaveLength(2);
    for (const [index, agentSessionId, prompt] of [[0, 'first', 'rain'], [1, 'second', 'sun']] as const) {
      const commands = getAgentCommands();
      expect(commands.some(cmd => cmd.name === 'edit_comic_panel')).toBe(true);
      const receipt = await executeAgentClientOperation({
        action: 'command', command: 'edit_comic_panel', agentSessionId,
        args: { pageId, mode: 'manual', panelId: panels[index].id, prompt },
      });
      expect(receipt.result).toMatchObject({ pageId, mode: 'manual', panelId: panels[index].id, updated: ['prompt'] });
    }
    expect((screen.getByRole('combobox', { name: '本格画面描述' }) as HTMLInputElement).value).toBe('sun');
    await edit({ mode: 'manual', panelId: panels[0].id });
    expect((screen.getByRole('combobox', { name: '本格画面描述' }) as HTMLInputElement).value).toBe('rain');
    await expect(edit({ mode: 'ai-page' }, true)).rejects.toThrow('只读');
    await edit({ mode: 'ai-page' });
    const applied = await apply({ mode: 'ai-page', templateId: 'two-vertical' }) as { panelIds: string[] };
    await edit({ mode: 'ai-page', panelId: applied.panelIds[1], summary: '第二格', visualNote: 'wide shot' });
    expect((screen.getByRole('textbox', { name: '镜头剧情（中文）' }) as HTMLInputElement).value).toBe('第二格');
    expect((screen.getByRole('textbox', { name: '机位与光影（英文）' }) as HTMLInputElement).value).toBe('wide shot');
    await expect(edit({ mode: 'manual', panelId: 'stale' })).rejects.toThrow('画格');
    await expect(apply({ mode: 'manual', templateId: 'two-horizontal' })).rejects.toThrow('模式');
    await expect(edit({ pageId: 'old-page', mode: 'manual' })).rejects.toThrow('切换');
    expect((await read()).creationMode).toBe('ai-page');
  });

  it('助手只读观察无字底图，按人脸框排版，整批撤销不丢台词', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string; bubbles: { id: string; text: string; x: number; y: number }[];
    }>;
    const { pageId } = await read();
    await executeAgentCommand('apply_comic_layout', { pageId, items: [
      { kind: 'bubble', x: 0.48, y: 0.13, text: '一' }, { kind: 'bubble', x: 0.52, y: 0.13, text: '二' },
      { kind: 'text', x: 0.45, y: 0.85, text: '砰' },
    ] }, false);
    const { bubbles } = await read();
    const render = vi.spyOn(comicExporter, 'renderComicPageToBlob').mockResolvedValue(new Blob());
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 800, height: 1200, close }));
    try {
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValueOnce({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
      vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,YQ==');
      const preview = await executeAgentCommand('inspect_comic_canvas', { hideLettering: true }, true);
      expect(preview).toMatchObject({ canvas: { pageId, hideLettering: true } });
      expect(render.mock.calls[0][0]).toMatchObject({ bubbles: [], texts: [] });
      expect(close).toHaveBeenCalledOnce();
      expect((await read()).bubbles).toEqual(bubbles);
    } finally { vi.unstubAllGlobals(); }
    const args = { pageId, ids: bubbles.map(b => b.id), avoid: [{ x: 0.4, y: 0.02, width: 0.2, height: 0.24 }] };
    const command = 'layout_comic_bubbles';
    await expect(executeAgentCommand(command, args, true)).rejects.toThrow('只读');
    const commands = getAgentCommands();
    expect(commands.some(cmd => cmd.name === command)).toBe(true);
    const receipt = await executeAgentClientOperation({ action: 'command', command, args });
    expect(receipt.result).toMatchObject({ pageId, ids: args.ids, avoidCount: 1 });
    const moved = (await read()).bubbles;
    expect(moved.map(b => b.text)).toEqual(['一', '二']);
    expect(moved.every(b => b.x < 0.4 || b.x > 0.6)).toBe(true);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await read()).bubbles).toEqual(bubbles);
  });

  it('助手按 ID 批量改气泡样式，拒绝只读和过期操作，整批一次撤销', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string; bubbles: { id: string; text: string }[];
    }>;
    const { pageId } = await read();
    await executeAgentCommand('apply_comic_layout', {
      pageId, items: ['甲', '乙', '丙'].map((text, i) => ({ kind: 'bubble', text, x: 0.2 + i * 0.3, y: 0.3 })),
    }, false);
    const { bubbles } = await read();
    const ids = [bubbles[0].id, bubbles[2].id];
    const style = { shape: 'shout', fillColor: '#FFF0CC', strokeColor: '#662211', strokeWidth: 5, textColor: '#aa2200', width: 0.32, height: 0.22, fontSize: 32 };
    const command = 'style_comic_bubbles';
    const args = { pageId, ids, style };
    await expect(executeAgentCommand(command, args, true)).rejects.toThrow('只读');
    await expect(executeAgentCommand(command, { ...args, pageId: 'old' }, false)).rejects.toThrow('切换');
    const commands = getAgentCommands();
    expect(commands.find(item => item.name === command)?.parameters.style).toMatchObject({ shape: expect.stringContaining('shout') });
    const receipt = await executeAgentClientOperation({ action: 'command', command, args });
    expect(receipt.result).toEqual({ pageId, ids });
    expect((await read()).bubbles).toEqual([{ ...bubbles[0], ...style }, bubbles[1], { ...bubbles[2], ...style }]);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await read()).bubbles).toEqual(bubbles);
  });

  it('lets the assistant position lettering, undo the batch and reject a stale page', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const command = (name: string, args = {}, readOnly = false) =>
      executeAgentCommand(name, args, readOnly);
    const read = async () => await command('read_comic_page', {}, true) as {
      pageId: string; texts: { id: string; x: number; y: number; text: string }[];
    };
    const { pageId } = await read();
    const args = { pageId, items: [
      { kind: 'text', x: 0.15, y: 0.22, text: '砰' },
      { kind: 'bubble', x: 0.8, y: 0.3, text: '等等！' },
    ] };
    await expect(command('apply_comic_layout', args, true)).rejects.toThrow('只读');
    await command('apply_comic_layout', args);
    expect((await read()).texts).toEqual([expect.objectContaining({ x: 0.15, y: 0.22, text: '砰' })]);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await read()).texts).toHaveLength(0);
    fireEvent.click(within(screen.getByLabelText('作品组漫画列表')).getByRole('button', { name: '新建页' }));
    await expect(command('apply_comic_layout', args)).rejects.toThrow('切换');
  });

  it('generates one page and applies lettering exactly once after a successful generation', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const draft = createInitialComicDraft();
    draft.creationMode = 'ai-page';
    draft.globalBasePrompt = 'comic';
    draft.aiPage.splitMode = 'single';
    draft.aiPage.layoutLockMode = 'txt2img';
    saveComicDraft(draft);
    vi.spyOn(naiKeyPool, 'prepareGenerationWithPool').mockResolvedValue({ pooled: true, ok: true, key: 'test' } as Awaited<ReturnType<typeof naiKeyPool.prepareGenerationWithPool>>);
    vi.spyOn(naiService, 'buildGenerationJobDescriptor').mockResolvedValue({} as Awaited<ReturnType<typeof naiService.buildGenerationJobDescriptor>>);
    const generate = vi.spyOn(generationSeries, 'beginGenerationSeries').mockReturnValue({
      session: { lastSavedItem: { id: 'img', imageUrl: '/test.png', params: {} } },
      settle: Promise.resolve({ success: true }),
    } as ReturnType<typeof generationSeries.beginGenerationSeries>);
    renderStudio();
    const args = { requestId: 'first', pageId: draft.id, agentPermissionMode: 'full', items: [{ kind: 'bubble', x: 0.2, y: 0.3, text: '你好' }] };
    const start = () => executeAgentCommand('generate_and_letter_comic', args, false);
    const read = () => executeAgentCommand('read_comic_page', {}, true);
    await start();
    await waitFor(async () => expect(await read()).toMatchObject({ hasGeneratedImage: true, generation: { state: 'succeeded' }, bubbles: [{ text: '你好', x: 0.2, y: 0.3 }] }));
    await start();
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('plans a template from the assistant in one call and discards a result after a page switch', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const response = {
      layoutHint: 'two panels', model: 'test', anchors: [], guidePanels: [
        { label: '近景', summary: '雨景', x: 0.1, y: 0.1, width: 0.8, height: 0.4 },
        { label: '远景', summary: '放晴', x: 0.1, y: 0.5, width: 0.8, height: 0.4 },
      ],
    };
    const plan = vi.spyOn(promptAgentService, 'planComicStoryboard').mockResolvedValue(response);
    const generate = vi.spyOn(generationSeries, 'beginGenerationSeries');
    renderStudio();
    const run = (args: Record<string, unknown>, readOnly = false) => executeAgentCommand('plan_comic_storyboard', args, readOnly);
    const args = { storyPrompt: '山中阵雨', templateId: 'two-horizontal', operationId: 's/test' };
    await expect(run(args, true)).rejects.toThrow('只读');
    await expect(run({ ...args, targetPanelCount: 4 })).rejects.toThrow('不一致');
    expect(plan).not.toHaveBeenCalled();
    const receipt = await run(args);
    expect(receipt).toMatchObject({ model: 'test', panels: [{ summary: '雨景' }, { summary: '放晴' }] });
    expect(plan.mock.calls[0][0]).toMatchObject({ storyPrompt: '山中阵雨', preserveExistingLayout: true, targetPanelCount: 2 });
    expect(plan.mock.calls[0][0].existingGuidePanels).toHaveLength(2);
    expect(await run(args)).toEqual(receipt);
    expect(plan).toHaveBeenCalledTimes(1);
    expect((screen.getByRole('textbox', { name: '漫画整页剧情描述' }) as HTMLTextAreaElement).value).toBe('山中阵雨');
    let finish!: (value: typeof response) => void;
    plan.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const controller = new AbortController();
    const cancelled = executeAgentCommand('plan_comic_storyboard', { storyPrompt: '取消' }, false, controller.signal);
    controller.abort();
    finish(response);
    await expect(cancelled).rejects.toThrow();
    expect(await executeAgentCommand('read_comic_page', {}, true)).toMatchObject({ story: '山中阵雨' });

    plan.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = run({ storyPrompt: '旧页', targetPanelCount: 3 });
    expect(plan.mock.calls[2][0]).toMatchObject({ preserveExistingLayout: false, targetPanelCount: 3 });
    fireEvent.click(within(screen.getByLabelText('作品组漫画列表')).getByRole('button', { name: '新建页' }));
    finish(response);
    await expect(pending).rejects.toThrow('未写入');
    expect(await executeAgentCommand('read_comic_page', {}, true)).toMatchObject({ story: '' });
    expect(generate).not.toHaveBeenCalled();
  });

  it('starts at Step 1 style tab for blank pages, steps into panel generation with anchors, and supports left page strip & Delete/Undo', () => {
    renderStudio();
    // 空白新页先停在步骤 1「画风设定」，顶栏无返回实验室按钮，且画布默认不选中任何格
    expect(screen.queryByRole('button', { name: '返回实验室' })).toBeNull();
    expect(screen.queryByRole('toolbar', { name: '当前格快捷操作' })).toBeNull();
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('tab', { name: /图层/ })).toBeNull();
    // 左侧作品组漫画页竖向滚动条默认可见，且支持直接新增一页
    const pageStrip = screen.getByLabelText('作品组漫画列表');
    expect(within(pageStrip).getByText('01')).toBeTruthy();
    fireEvent.click(within(pageStrip).getByRole('button', { name: '新建页' }));
    expect(within(pageStrip).getByText('02')).toBeTruthy();

    // Tab 1 空白页正面词按方案 A 默认展开，负面词默认折叠；通过底部下一步按钮推进到「分镜生图」
    expect(screen.getByRole('button', { name: /^正面词/ }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /^负面词/ }).getAttribute('aria-expanded')).toBe('false');
    expect(within(screen.getByRole('group', { name: '创作模式' })).getByRole('button', { name: '逐格' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('button', { name: /生成第 1 格/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('请先填写全页画风或本格画面描述')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /下一步：分镜/ }));
    expect(screen.getByRole('tab', { name: /^分镜/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('button', { name: '生成与模式设置' })).toBeNull();
    const panelGenerateButton = screen.getByRole('button', { name: /生成第 1 格/ }) as HTMLButtonElement;
    expect(panelGenerateButton).toBeTruthy();
    expect(panelGenerateButton.disabled).toBe(true);
    expect(screen.getByText('请先填写全页画风或本格画面描述')).toBeTruthy();
    // 复用 Atelier 提示词框外操作（提示词为空时不渲染 Tag 单元区与翻译栏）
    expect(screen.getByTitle('复制本格画面描述')).toBeTruthy();

    // 通过「+ 角色」统一选择面板从角色库加入角色锚点并追加「+ 场景/道具」点，且画布锚点落在第 1 格高度内
    fireEvent.click(screen.getByRole('button', { name: '添加角色定位' }));
    fireEvent.click(screen.getByRole('button', { name: /银发女主/ }));
    expect(screen.getByText('已用 1 / 建议 12')).toBeTruthy();
    expect(screen.getByRole('button', { name: '定位点 银发女主' })).toBeTruthy();
    const canvasPin = screen.getByRole('button', { name: '画布定位点 银发女主' });
    const pinTopPercent = parseFloat(canvasPin.style.top);
    expect(pinTopPercent).toBeGreaterThan(5);
    expect(pinTopPercent).toBeLessThan(30);

    fireEvent.click(screen.getByRole('button', { name: '添加场景定位' }));
    expect(screen.getByText('已用 2 / 建议 12')).toBeTruthy();

    // 点击格号条切换到第 2 格，Delete 键删除，撤销恢复
    fireEvent.click(screen.getByRole('button', { name: '切换到第 2 格' }));
    expect((screen.getByRole('textbox', { name: '分镜格名称' }) as HTMLInputElement).value).toBe('第 2 格');
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(screen.queryByRole('button', { name: '切换到第 4 格' })).toBeNull();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect(screen.getByRole('button', { name: '切换到第 4 格' })).toBeTruthy();
  });

  it('supports style tab searchable chain picker, monochrome protection, and core-only shortcuts', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    const { notify } = renderStudio();

    // 步骤 1「画风设定」：只保留风格串与可编辑提示词，不显示复制/提示词库/更多操作等标题按钮
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTitle('复制全页公共画风提示词')).toBeNull();
    expect(screen.queryByRole('button', { name: '风格更多操作' })).toBeNull();
    expect(screen.queryByRole('button', { name: '插入提示词库' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '选择风格串' }));
    fireEvent.change(screen.getByRole('searchbox', { name: '搜索风格串' }), { target: { value: '清透' } });
    fireEvent.click(screen.getByRole('button', { name: /清透日漫风/ }));
    expect(notify).toHaveBeenCalled();

    // 画风「生图规格」直切黑白网点漫：编辑态空分镜格与页条缩略图同步叠加网点纸纹理
    fireEvent.click(screen.getByRole('button', { name: '黑白网点漫' }));
    expect(screen.getByRole('button', { name: '黑白网点漫' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelectorAll('[data-halftone-overlay="panel"]').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '全彩漫画' }));
    expect(document.querySelector('[data-halftone-overlay="panel"]')).toBeNull();

    // 顶栏工具条只保留核心工具：不再有「更多画布工具」与工具选项浮动条
    expect(screen.queryByRole('button', { name: '更多画布工具' })).toBeNull();
    expect(screen.queryByRole('toolbar', { name: '工具选项' })).toBeNull();
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');

    // 保留核心单键（V/R/C/M/B/T）；已移除的抓手/缩放/画笔/橡皮/贴纸单键不再切换工具
    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    for (const key of ['h', 'z', 'p', 'e', 's']) {
      fireEvent.keyDown(window, { key });
      expect(stage.className).toContain('cursor-default');
    }
    fireEvent.keyDown(window, { key: 'm' });
    expect(stage.className).toContain('cursor-move');
    fireEvent.keyDown(window, { key: 'v' });
    expect(stage.className).toContain('cursor-default');

    // 切到步骤 3「嵌字」，右上不再出现浮动图层抽屉
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    expect(screen.getByRole('tab', { name: /^后期/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('region', { name: 'PS 图层面板' })).toBeNull();
    expect(screen.queryByText('图层与叠加图片')).toBeNull();
  });

  it('supports Phase 2 AI whole-page storyboard orchestration, collapsible advanced lock controls, and bubble-to-vector conversion', async () => {
    saveComicDraft({ ...createInitialComicDraft(), aiPage: { ...createInitialComicDraft().aiPage, guidePanels: createGuidePanelsFromTemplate('two-horizontal') } });
    const planSpy = vi.spyOn(promptAgentService, 'planComicStoryboard').mockResolvedValue({
      title: '雨中递伞',
      layoutHint: '4-panel manga page, clean white gutters',
      guidePanels: [
        { label: '第 1 格', summary: '雨中教室门口', x: 0.04, y: 0.04, width: 0.92, height: 0.44 },
        { label: '第 2 格', summary: '递出透明雨伞', x: 0.04, y: 0.52, width: 0.92, height: 0.44 },
      ],
      anchors: [
        { kind: 'character', label: '银发女主-格1', prompt: '1girl, silver hair, umbrella', negativePrompt: '', x: 0.35, y: 0.25, enabled: true },
        { kind: 'bubble', label: '台词-格2', prompt: 'tail pointing left', negativePrompt: '', x: 0.72, y: 0.65, enabled: true, bubbleShape: 'oval', bubbleText: '一起走吧' },
      ],
      model: 'mock-llm',
    });

    const { notify } = renderStudio();

    // 在设定页切到黑底并确认同步，再进入步骤 2「分镜」（手动模式的画格快捷条必须自动隐藏）
    fireEvent.click(within(screen.getByRole('group', { name: '创作模式' })).getByRole('button', { name: 'AI 整页' }));
    expect(within(screen.getByRole('group', { name: '创作模式' })).getByRole('button', { name: 'AI 整页' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '黑底' }));
    expect(screen.getByRole('button', { name: '黑底' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    // 展开底部折叠设置条，验证按框线出图、光照词控制，且底色不再重复出现
    const aiSettingsSummary = screen.getByRole('button', { name: /^整页出图/ });
    expect(aiSettingsSummary.textContent).toContain('按框线出图');
    expect(aiSettingsSummary.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(aiSettingsSummary);
    expect(aiSettingsSummary.getAttribute('aria-expanded')).toBe('true');
    const lockSwitch = screen.getByRole('switch', { name: '严格按画布框线出图' });
    expect(lockSwitch.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(lockSwitch);
    expect(lockSwitch.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(lockSwitch);
    expect(lockSwitch.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText('页面底色')).toBeNull();
    const atmosInput = screen.getByRole('textbox', { name: '全页统一环境光照词' }) as HTMLInputElement;
    fireEvent.change(atmosInput, { target: { value: 'warm afternoon library sunlight' } });
    expect(atmosInput.value).toBe('warm afternoon library sunlight');
    // 黑底从设定页同步带到 AI 整页，未生成时画布呈 #08080a
    const stageEl = screen.getByRole('application', { name: '漫画分镜画布' });
    expect((stageEl as HTMLElement).style.backgroundColor).toBe('rgb(8, 8, 10)');

    expect(screen.queryByRole('toolbar', { name: '分镜格快捷操作' })).toBeNull();
    expect(screen.getByRole('tab', { name: /^分镜/ }).getAttribute('aria-selected')).toBe('true');
    const aiGenerateButton = screen.getByRole('button', { name: /生成整页/ }) as HTMLButtonElement;
    expect(aiGenerateButton.disabled).toBe(true);
    expect(screen.getByText('请先填写全页画风或编排定位点')).toBeTruthy();

    // 勾选出场角色并输入剧情，点击 AI 编排分镜与锚点
    fireEvent.click(screen.getByRole('button', { name: /选择出场角色/ }));
    fireEvent.click(screen.getByRole('button', { name: /银发女主/ }));
    fireEvent.change(screen.getByRole('textbox', { name: '漫画整页剧情描述' }), {
      target: { value: '放学后下雨，银发少女递伞给少年' },
    });
    fireEvent.click(screen.getByRole('button', { name: /AI 编排分镜与定位点/ }));

    await waitFor(() => {
      expect(planSpy).toHaveBeenCalledTimes(1);
    });
    expect(planSpy.mock.calls[0][0].castCharacters?.[0]?.name).toBe('银发女主');
    expect(planSpy.mock.calls[0][0].preserveExistingLayout).toBe(true);
    expect(planSpy.mock.calls[0][0].existingGuidePanels?.length).toBeGreaterThan(0);

    // 画布渲染整页可拖定位点，且气泡定位直接在漫画上可视化显示真实台词气泡（而非盲猜橙色圆点）
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '整页定位点 银发女主-格1' })).toBeTruthy();
      expect(screen.getByText('一起走吧')).toBeTruthy();
      expect(screen.getByText('AI 气泡')).toBeTruthy();
    });
    await waitFor(() => {
      expect((screen.getByRole('button', { name: /生成整页/ }) as HTMLButtonElement).disabled).toBe(false);
    });

    // 一键将气泡定位转为可编辑气泡
    fireEvent.click(screen.getByRole('button', { name: /气泡定位转为可编辑气泡/ }));
    expect(screen.getByText('当前对白气泡')).toBeTruthy();
    expect(notify).toHaveBeenCalled();
  });

  it('supports Phase 4 two-level comic bookshelf (create book, add page, reorder, open reader)', async () => {
    renderStudio();

    // 点击顶栏书架按钮打开两级漫画书架（默认自带「速写单页集」）
    fireEvent.click(screen.getByRole('button', { name: '切换页面与作品' }));
    fireEvent.click(screen.getByRole('button', { name: /打开书架/ }));
    expect(screen.getByRole('dialog', { name: '漫画书架与整话阅读' })).toBeTruthy();
    expect(screen.getAllByText('速写单页集').length).toBeGreaterThan(0);

    // 新建一部作品（通过新建漫画作品规格弹窗）并新增第二页
    fireEvent.click(screen.getByRole('button', { name: /新建作品/ }));
    const createDialog = screen.getByRole('dialog', { name: '新建漫画作品' });
    // 新建作品弹窗保持极简：不渲染版式滑块、折叠区与版式摘要
    expect(within(createDialog).queryAllByRole('slider')).toHaveLength(0);
    expect(within(createDialog).queryByText('原稿版式细节')).toBeNull();
    expect(within(createDialog).queryByText(/右→左 · 竖排 · 边距/)).toBeNull();
    fireEvent.change(within(createDialog).getByRole('textbox', { name: '作品名称' }), { target: { value: '第 1 话 雨夜车站' } });
    fireEvent.click(within(createDialog).getByRole('button', { name: '创建作品' }));
    expect(screen.getAllByText('第 1 话 雨夜车站').length).toBeGreaterThan(0);

    // 通过左侧页条快捷样式菜单新增空白画布页，验证新建页生效
    fireEvent.click(screen.getByRole('button', { name: '选择新建页样式' }));
    fireEvent.click(within(screen.getByRole('menu', { name: '新建页样式' })).getByRole('menuitem', { name: '空白画布' }));
    expect(within(screen.getByLabelText('作品组漫画列表')).getByText('02')).toBeTruthy();

    // 重新打开书架验证两页存在、连续阅读与工程导入/导出入口完整
    fireEvent.click(screen.getByRole('button', { name: '切换页面与作品' }));
    fireEvent.click(screen.getByRole('button', { name: /打开书架/ }));
    expect(within(screen.getByRole('dialog', { name: '漫画书架与整话阅读' })).getByText(/^P?02$/)).toBeTruthy();

    // 切换进入连续阅读视图并切回书架，同时验证可编辑工程导入/导出入口存在
    expect(screen.getByRole('button', { name: /导出工程/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /导入工程/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /连续阅读/ }));
    expect(screen.getByRole('button', { name: /返回书架/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /返回书架/ }));
    expect(screen.getByRole('button', { name: /打包导出 ZIP/ })).toBeTruthy();
  });

  it('exposes batch panel generation, full V5 parameter tuning, rich bubble styling, and custom layout templates', () => {
    const onForceEmptySeedChange = vi.fn();
    renderStudio({ forceEmptySeed: false, onForceEmptySeedChange });

    // 设定页签的负面词与高级生图参数默认折叠，折叠态不渲染对应字段
    const tuningToggle = screen.getByRole('button', { name: /^高级生图参数/ });
    const positiveToggle = screen.getByRole('button', { name: '正面词' });
    const negativeToggle = screen.getByRole('button', { name: '负面词' });
    expect(positiveToggle.getAttribute('aria-expanded')).toBe('true');
    expect(negativeToggle.getAttribute('aria-expanded')).toBe('false');
    expect(tuningToggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('combobox', { name: '全页公共负面词' })).toBeNull();
    expect(screen.queryByRole('spinbutton', { name: '种子' })).toBeNull();
    expect(screen.getByRole('button', { name: /下一步：分镜/ }).closest('.flex-none')?.contains(tuningToggle)).toBe(false);
    fireEvent.click(tuningToggle);
    const guidanceLabel = screen.getByText('引导控制');
    expect(tuningToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('combobox', { name: '质量预设' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '负面预设' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '采样器' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '噪声调度' })).toBeTruthy();
    const forceEmptySeedSwitch = screen.getByRole('switch', { name: '强制置空' });
    expect(forceEmptySeedSwitch.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(forceEmptySeedSwitch);
    expect(onForceEmptySeedChange).toHaveBeenCalledWith(true);
    const stepsInput = screen.getByRole('spinbutton', { name: '生成步数' });
    const varietySwitch = screen.getByRole('switch', { name: 'Variety+（多样性）' });
    const seedInput = screen.getByRole('spinbutton', { name: '种子' }) as HTMLInputElement;
    expect(stepsInput.compareDocumentPosition(seedInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(seedInput.compareDocumentPosition(varietySwitch) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(guidanceLabel.parentElement).toBe(varietySwitch.parentElement);
    const guidanceGroup = varietySwitch.closest('.space-y-2');
    expect(guidanceGroup?.contains(guidanceLabel)).toBe(true);
    expect(guidanceGroup?.contains(screen.getByRole('slider', { name: 'CFG Scale' }))).toBe(true);
    expect(guidanceGroup?.contains(screen.getByRole('slider', { name: 'CFG Rescale' }))).toBe(true);
    expect(guidanceGroup?.contains(seedInput)).toBe(false);
    expect(screen.queryByRole('button', { name: '随机 Seed' })).toBeNull();
    fireEvent.change(seedInput, { target: { value: '123456' } });
    expect(seedInput.value).toBe('123456');
    expect(varietySwitch.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(varietySwitch);
    expect(screen.getByRole('switch', { name: 'Variety+（多样性）' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('slider', { name: 'CFG Scale' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'CFG Rescale' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /下一步：分镜/ })).toBeTruthy();

    // 生成方式、页面/气泡设置与气泡方式入口可用，顶栏不再设生成弹窗
    expect(screen.getByText('生成方式')).toBeTruthy();
    expect(screen.getByText('页面与气泡')).toBeTruthy();
    expect(screen.getByRole('button', { name: '黑白网点漫' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '气泡方式' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '生成与模式设置' })).toBeNull();

    // 进入步骤 2「分镜生图」确认手动逐格提供「整页生成」一键顺序生图入口
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    expect(screen.getByRole('button', { name: /生成剩余 \d+ 格/ })).toBeTruthy();

    // 顶栏「分镜模板」快捷弹层支持存为模板，模板管理中删除自定义模板
    fireEvent.click(screen.getByRole('button', { name: '分镜模板' }));
    expect(screen.queryByRole('button', { name: /常用叙事/ })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: '自定义模板名称' }), { target: { value: '我的经典四格' } });
    fireEvent.click(screen.getByRole('button', { name: /存为模板/ }));
    expect(screen.getByText('我的经典四格')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '模板管理' }));
    fireEvent.click(screen.getByRole('button', { name: '删除自定义模板 我的经典四格' }));
    expect(screen.queryByRole('button', { name: '删除自定义模板 我的经典四格' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));

    // 添加矢量气泡后，右侧属性栏支持字体、旋转、边框粗细与颜色调节
    fireEvent.click(screen.getByRole('button', { name: '分镜模板' }));
    fireEvent.click(screen.getByRole('button', { name: '添加气泡' }));
    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 500, bottom: 700, width: 500, height: 700, toJSON: () => ({}),
    });
    fireEvent(stage, new MouseEvent('pointerdown', {
      bubbles: true,
      button: 0,
      clientX: 120,
      clientY: 120,
    }));
    expect(screen.getByRole('combobox', { name: '气泡字体' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '爆裂吼叫' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /更多样式/ }));
    expect(screen.getByRole('button', { name: '意识放射' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '心理双线' })).toBeTruthy();
    // 字体库管理已归位至右侧「嵌字」栏（默认折叠）
    expect(screen.getByRole('button', { name: '导入本机字体' })).toBeTruthy();
    const styleDetailsSummary = screen.getByText('外观微调');
    expect((styleDetailsSummary.closest('details') as HTMLDetailsElement).open).toBe(false);
    fireEvent.click(styleDetailsSummary);
    expect(screen.getByRole('slider', { name: '气泡旋转角度' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: '气泡边框粗细' })).toBeTruthy();
    expect(screen.getByLabelText('气泡底色')).toBeTruthy();
    // Tab 3 顶部快捷新建栏支持一键添加气泡 / 文字 / 贴纸并展示可视化贴纸网格
    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    expect(within(inspectorAside).getByRole('button', { name: '添加气泡' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '添加文字' })).toBeTruthy();
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '添加贴纸' }));
    expect(screen.getByText('当前贴纸')).toBeTruthy();
    expect(screen.getByRole('button', { name: '青筋' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: '速度线' }).length).toBeGreaterThanOrEqual(2);
  });

  it('renders live WYSIWYG bubble anchor with floating toolbar and keeps canvas free of floating options/drawer', () => {
    renderStudio();

    // 先在画风「生图规格」开启「空白气泡直出 + 后期嵌字」，再切到步骤 2「分镜生图」验证手动模式气泡点所见即所得交互
    fireEvent.change(screen.getByRole('combobox', { name: '气泡方式' }), { target: { value: 'empty-bubble' } });
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '添加气泡定位' }));
    expect(screen.getByText('气泡预演')).toBeTruthy();
    expect(screen.getByRole('toolbar', { name: '气泡快捷编辑条' })).toBeTruthy();

    // 双击画布上的气泡必须立刻弹出原地编辑文本框
    fireEvent.doubleClick(screen.getByText('台词'));
    const inlineBox = screen.getByRole('textbox', { name: '原地编辑文字' }) as HTMLTextAreaElement;
    fireEvent.change(inlineBox, { target: { value: '原地改词成功' } });
    fireEvent.keyDown(inlineBox, { key: 'Enter', ctrlKey: true });
    expect(screen.getByText('原地改词成功')).toBeTruthy();

    // 切到 AI 整页时，手动模式气泡快捷条不得悬空残留
    fireEvent.click(screen.getByRole('tab', { name: /^设定/ }));
    fireEvent.click(within(screen.getByRole('group', { name: '创作模式' })).getByRole('button', { name: 'AI 整页' }));
    expect(screen.queryByRole('toolbar', { name: '气泡快捷编辑条' })).toBeNull();
    fireEvent.click(within(screen.getByRole('group', { name: '创作模式' })).getByRole('button', { name: '逐格' }));
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    const bubbleTextEl = screen.getByText('原地改词成功');
    fireEvent.pointerDown(bubbleTextEl, { button: 0, clientX: 200, clientY: 200 });
    fireEvent.pointerUp(bubbleTextEl);

    // 一键转为可编辑气泡，右侧自动切到步骤 3「后期」
    fireEvent.click(within(screen.getByRole('toolbar', { name: '气泡快捷编辑条' })).getByRole('button', { name: '转为可编辑气泡' }));
    expect(screen.getByText('当前对白气泡')).toBeTruthy();

    // 画布不再渲染工具选项浮动条与右上浮动图层抽屉
    expect(screen.queryByRole('toolbar', { name: '工具选项' })).toBeNull();
    expect(screen.queryByRole('button', { name: '更多画布工具' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'PS 图层面板' })).toBeNull();
  });

  it('flags mixed-in character tags in imported style chains inside the built-in prompt delete mode without extra banners', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    const notify = vi.fn();
    const mixedChain: PromptChain = {
      ...mockChains[0],
      id: 'style-mixed',
      name: '带人物混写画风',
      basePrompt: 'artist:example, anime coloring, 1girl, silver hair, sailor uniform',
      params: {
        ...mockChains[0].params,
        characters: [{ id: 'c1', enabled: true, prompt: '1boy, black hair', negativePrompt: '', x: 0.5, y: 0.5 }],
      },
    };
    render(
      <ConfirmDialogProvider>
        <ComicStudio chains={[mixedChain, mockChains[1]]} notify={notify} />
      </ConfirmDialogProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: '选择风格串' }));
    fireEvent.click(screen.getByRole('button', { name: /带人物混写画风/ }));
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('已自动剔除 1 个独立角色'));

    // 不额外弹出提醒横幅，直接标红疑似混入的角色词并在垃圾桶按钮右上角显示待删角标提示
    const styleInput = screen.getByRole('combobox', { name: '全页公共画风提示词' }) as HTMLTextAreaElement;
    const promptContainer = styleInput.closest('div')!.parentElement!;
    expect(screen.queryByRole('status', { name: '画风角色词提醒' })).toBeNull();
    const warningSelectBtn = within(promptContainer).getByRole('button', { name: '选中疑似待删词' });
    const badge = warningSelectBtn.querySelector('[data-warning-indicator="true"]');
    expect(badge?.textContent).toBe('3');

    // 点击垃圾桶一键选中全部检测到的 3 个角色词；点其中一个可取消勾选（待删计数 3 -> 2）
    fireEvent.click(warningSelectBtn);
    const flaggedChips = promptContainer.querySelectorAll('[data-warning-tag="true"]');
    expect(flaggedChips.length).toBe(3);
    expect(flaggedChips[0].getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(flaggedChips[0]);
    expect(flaggedChips[0].getAttribute('aria-pressed')).toBe('false');
    expect(within(promptContainer).getByRole('button', { name: '删除选中的 Tag' }).getAttribute('title')).toContain('2 个 Tag');

    // 再点回来重新选中，一键删掉全部 3 个角色词
    fireEvent.click(flaggedChips[0]);
    const deleteBtn = within(promptContainer).getByRole('button', { name: '删除选中的 Tag' });
    expect(deleteBtn.getAttribute('title')).toContain('3 个 Tag');
    fireEvent.click(deleteBtn);
    expect(styleInput.value).toBe('artist:example, anime coloring');
    expect(within(promptContainer).getByRole('button', { name: '删除选中的 Tag' }).querySelector('[data-warning-indicator="true"]')).toBeNull();

    // 直接复用提示词菜单自带的「撤销」按钮恢复原串，垃圾桶角标同步恢复
    fireEvent.click(within(promptContainer).getByRole('button', { name: '撤销' }));
    expect(styleInput.value).toBe('artist:example, anime coloring, 1girl, silver hair, sailor uniform');
    expect(within(promptContainer).getByRole('button', { name: '选中疑似待删词' }).querySelector('[data-warning-indicator="true"]')?.textContent).toBe('3');
  });

  it('exposes clickable anchor switchers and structured comic anchor commands for the AI assistant', async () => {
    renderStudio();

    const commandNames = getAgentCommands().map(cmd => cmd.name);
    expect(commandNames).toEqual(expect.arrayContaining(['list_comic_anchors', 'add_comic_anchor', 'update_comic_anchor']));

    // 通过结构化命令直接添加角色锚点 1 与 2，并分别切回编辑（手动逐格模式）
    await executeAgentCommand('add_comic_anchor', { kind: 'character', label: '主角甲', prompt: '1boy, black hair', x: 0.3, y: 0.5 }, false);
    await executeAgentCommand('add_comic_anchor', { kind: 'character', label: '女主乙', prompt: '1girl, silver hair', x: 0.7, y: 0.5 }, false);

    const switch1 = await screen.findByRole('button', { name: '切换到定位点 1：主角甲' });
    const switch2 = await screen.findByRole('button', { name: '切换到定位点 2：女主乙' });
    expect(switch2.getAttribute('aria-expanded')).toBe('true');

    // 点击原生切换按钮可切回锚点 1，再通过命令直接按序号更新锚点 2
    fireEvent.click(switch1);
    expect(switch1.getAttribute('aria-expanded')).toBe('true');
    expect(switch2.getAttribute('aria-expanded')).toBe('false');

    await executeAgentCommand('update_comic_anchor', { index: 2, prompt: '1girl, silver hair, smiling' }, false);
    const listed = await executeAgentCommand('list_comic_anchors', {}, true) as { anchors: Array<{ index: number; label: string; prompt: string; selected: boolean }> };
    expect(listed.anchors).toHaveLength(2);
    expect(listed.anchors[1]).toMatchObject({ index: 2, label: '女主乙', prompt: '1girl, silver hair, smiling', selected: true });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '切换到定位点 2：女主乙' }).getAttribute('aria-expanded')).toBe('true');
    });

    // 切到 AI 整页模式同样支持结构化添加、切换与按序号更新锚点
    fireEvent.click(screen.getByRole('tab', { name: /^设定/ }));
    fireEvent.click(within(screen.getByRole('group', { name: '创作模式' })).getByRole('button', { name: 'AI 整页' }));
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    await executeAgentCommand('add_comic_anchor', { kind: 'character', label: '整页角色一', prompt: '1girl, red scarf' }, false);
    await executeAgentCommand('add_comic_anchor', { kind: 'character', label: '整页角色二', prompt: '1boy, glasses' }, false);
    const aiSwitch1 = await screen.findByRole('button', { name: '切换到定位点 1：整页角色一' });
    fireEvent.click(aiSwitch1);
    expect(aiSwitch1.getAttribute('aria-expanded')).toBe('true');
  });

  it('registers state, template listing/apply, and storyboard apply canvas commands for the AI assistant', async () => {
    const customSaved = saveCustomComicTemplate('双格对开自定义', [
      {
        id: 'c1',
        name: '上格',
        points: rectToPolygon(0.02, 0.02, 0.96, 0.46),
        rotation: 0,
        zIndex: 1,
        borderColor: '#111827',
        borderWidth: 3,
        backgroundColor: '#f8fafc',
        prompt: '',
        negativePrompt: '',
        anchors: [],
        useCoords: true,
      },
      {
        id: 'c2',
        name: '下格',
        points: rectToPolygon(0.02, 0.52, 0.96, 0.46),
        rotation: 0,
        zIndex: 2,
        borderColor: '#111827',
        borderWidth: 3,
        backgroundColor: '#f8fafc',
        prompt: '',
        negativePrompt: '',
        anchors: [],
        useCoords: true,
      },
    ]);
    const customTemplateId = customSaved[0].id;

    renderStudio();

    const commands = getAgentCommands();
    const byName = new Map(commands.map(cmd => [cmd.name, cmd]));
    expect(byName.get('get_comic_studio_state')?.readOnly).toBe(true);
    expect(byName.get('list_comic_templates')?.readOnly).toBe(true);
    expect(byName.get('apply_comic_template')?.readOnly).toBe(false);
    expect(byName.get('apply_comic_storyboard')?.readOnly).toBe(false);

    // 1. 读取漫画工坊状态摘要
    const initialState = await executeAgentCommand('get_comic_studio_state', {}, true) as {
      book: { id: string; title: string; pageCount: number };
      page: { id: string; title: string; index: number };
      canvas: { width: number; height: number; gutterPx: number };
      creationMode: string;
      panels: { count: number; items: Array<{ index: number; id: string }> };
      guidePanels: { count: number };
      templates: { builtinCount: number; customCount: number };
    };
    expect(initialState.book.id).toBeTruthy();
    expect(initialState.page.id).toBeTruthy();
    expect(initialState.canvas).toMatchObject({ width: 832, height: 1216, gutterPx: 14 });
    expect(initialState.creationMode).toBe('manual');
    expect(initialState.panels.count).toBeGreaterThan(0);
    expect(initialState.templates.builtinCount).toBeGreaterThan(0);
    expect(initialState.templates.customCount).toBe(1);

    // 2. 查询全部与按分类过滤的分镜模板
    const allTemplates = await executeAgentCommand('list_comic_templates', {}, true) as {
      builtin: Array<{ id: string; label: string; category: string; panelCount: number; description: string }>;
      custom: Array<{ id: string; label: string; panelCount: number }>;
    };
    expect(allTemplates.builtin.length).toBe(initialState.templates.builtinCount);
    expect(allTemplates.custom).toEqual([
      expect.objectContaining({ id: customTemplateId, label: '双格对开自定义', panelCount: 2 }),
    ]);

    const filteredTemplates = await executeAgentCommand('list_comic_templates', { category: 'hero' }, true) as {
      builtin: Array<{ id: string; category: string }>;
    };
    expect(filteredTemplates.builtin.length).toBeGreaterThan(0);
    expect(filteredTemplates.builtin.every(tpl => tpl.category === 'hero')).toBe(true);

    // 3. 无效模板 ID 报错并提示 list_comic_templates
    await expect(
      executeAgentCommand('apply_comic_template', { templateId: 'non-existent-template' }, false),
    ).rejects.toThrow(/list_comic_templates/);

    // 4. 直接套用内置与自定义模板（无阻塞弹窗），支持 top/bottom 区域
    const targetBuiltin = allTemplates.builtin.find(tpl => tpl.id === 'single-splash') || allTemplates.builtin[0];
    const appliedBuiltin = await executeAgentCommand('apply_comic_template', {
      templateId: targetBuiltin.id,
      scope: 'full',
    }, false) as { ok: boolean; templateId: string; custom: boolean; scope: string; mode: string; panelCount: number };
    expect(appliedBuiltin).toMatchObject({
      ok: true,
      templateId: targetBuiltin.id,
      custom: false,
      scope: 'full',
      mode: 'manual',
      panelCount: targetBuiltin.panelCount,
    });

    const appliedCustom = await executeAgentCommand('apply_comic_template', {
      templateId: customTemplateId,
      custom: true,
      scope: 'top',
    }, false) as { ok: boolean; templateId: string; custom: boolean; scope: string; panelCount: number };
    expect(appliedCustom).toMatchObject({
      ok: true,
      templateId: customTemplateId,
      custom: true,
      scope: 'top',
    });
    expect(appliedCustom.panelCount).toBeGreaterThanOrEqual(2);

    // 5. 应用 AI 整页分镜编排（切换至 ai-page，写入引导格、锚点与可选气泡，并支持追加模式）
    const appliedBoard = await executeAgentCommand('apply_comic_storyboard', {
      title: '雨夜偶遇',
      summary: '女主在雨夜街头奔跑并遇见撑伞的少年。',
      layoutHint: '2-panel vertical manga page, crisp white gutters',
      guidePanels: [
        { label: '第 1 格', summary: '雨夜街景远景', visualNote: 'wide shot, rainy street', x: 0.04, y: 0.04, width: 0.92, height: 0.44 },
        { label: '第 2 格', summary: '转角回眸特写', visualNote: 'close-up, looking back', x: 0.04, y: 0.52, width: 0.92, height: 0.44 },
      ],
      anchors: [
        { kind: 'character', label: '女主·雨中奔跑', prompt: '1girl, silver hair, running in rain', x: 0.5, y: 0.25 },
      ],
      bubbles: [
        { shape: 'oval', text: '等等！', x: 0.72, y: 0.16 },
      ],
    }, false) as {
      ok: boolean;
      creationMode: string;
      title: string;
      guidePanelCount: number;
      anchorCount: number;
      bubbleCount: number;
    };
    expect(appliedBoard).toMatchObject({
      ok: true,
      creationMode: 'ai-page',
      title: '雨夜偶遇',
      guidePanelCount: 2,
      anchorCount: 1,
      bubbleCount: 1,
    });

    const appendedBoard = await executeAgentCommand('apply_comic_storyboard', {
      replaceExisting: false,
      anchors: [
        { kind: 'character', label: '少年·撑伞', prompt: '1boy, black hair, holding umbrella', x: 0.48, y: 0.72 },
      ],
    }, false) as { anchorCount: number; guidePanelCount: number; bubbleCount: number };
    expect(appendedBoard).toMatchObject({ guidePanelCount: 2, anchorCount: 2, bubbleCount: 1 });

    // 验证只读状态查询已反映最新编排结果，且锚点命令可读取新编排的锚点
    const finalState = await executeAgentCommand('get_comic_studio_state', {}, true) as {
      creationMode: string;
      page: { title: string };
      guidePanels: { count: number };
      anchorCount: number;
      bubbleCount: number;
    };
    expect(finalState).toMatchObject({
      creationMode: 'ai-page',
      page: { title: '雨夜偶遇' },
      guidePanels: { count: 2 },
      anchorCount: 2,
      bubbleCount: 1,
    });
    const anchors = await executeAgentCommand('list_comic_anchors', {}, true) as {
      creationMode: string;
      anchors: Array<{ label: string }>;
    };
    expect(anchors.creationMode).toBe('ai-page');
    expect(anchors.anchors.map(a => a.label)).toEqual(['女主·雨中奔跑', '少年·撑伞']);
  });

  it('handles cross-tab clean sync, revision conflict dialog with 3 recovery actions, and templates refresh', async () => {
    let crossTabListener: ((event: ComicCrossTabEvent) => void) | null = null;
    vi.spyOn(comicBookshelfServiceModule, 'subscribeComicCrossTabEvents').mockImplementation(listener => {
      crossTabListener = listener;
      return () => { crossTabListener = null; };
    });

    const basePage = createInitialComicDraft();
    basePage.title = '初始标题';
    const initialBook = createComicBook('同步测试作品', [basePage], { id: 'book-sync-1' });
    initialBook.revision = 1;

    const remotePage = { ...basePage, title: '另一标签页新标题', updatedAt: Date.now() + 100 };
    const remoteBook = { ...initialBook, pages: [remotePage], revision: 2, updatedAt: Date.now() + 100 };

    const loadSpy = vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({
      books: [initialBook],
      syncedToServer: true,
    });
    const saveSpy = vi.spyOn(comicBookshelfService, 'saveBook').mockResolvedValue({
      ok: true,
      book: { ...initialBook, revision: 2 },
      syncedToServer: true,
    });

    const { notify } = renderStudio();
    await waitFor(() => {
      expect(loadSpy).toHaveBeenCalledTimes(1);
    });
    expect(crossTabListener).not.toBeNull();
    void broadcastComicCrossTabEvent;

    // 1. 干净标签页收到其他标签页 book-saved -> 静默同步并提示
    loadSpy.mockResolvedValueOnce({ books: [remoteBook], syncedToServer: true });
    crossTabListener!({ type: 'book-saved', bookId: 'book-sync-1', revision: 2, updatedAt: remoteBook.updatedAt });
    await waitFor(() => {
      expect(notify).toHaveBeenCalledWith('已在另一标签页同步最新改动');
    });

    // 2. 本地有未保存修改时保存返回 409 revision_conflict -> 弹出冲突弹窗，三选一动作可用
    saveSpy.mockResolvedValueOnce({
      ok: false,
      book: remoteBook,
      syncedToServer: false,
      conflict: {
        code: 'revision_conflict',
        currentRevision: 3,
        latestBook: { ...remoteBook, revision: 3, pages: [{ ...remotePage, title: '远端第3版' }] },
        message: '该作品已在其他标签页或窗口更新',
      },
    });
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '添加场景定位' }));
    // 切换页面/触发持久化前等待防抖保存触发
    await waitFor(() => {
      expect(screen.getByRole('alertdialog')).toBeTruthy();
    }, { timeout: 2000 });
    expect(saveSpy.mock.calls[0]?.[1]).toEqual({ expectedRevision: 2 });
    expect(screen.getByRole('button', { name: '加载最新' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '覆盖保存' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '另存为副本' })).toBeTruthy();

    // 动作 A：覆盖保存 -> 带 forceOverwrite: true 并关闭冲突弹窗
    saveSpy.mockResolvedValueOnce({
      ok: true,
      book: { ...remoteBook, revision: 4 },
      syncedToServer: true,
    });
    fireEvent.click(screen.getByRole('button', { name: '覆盖保存' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(saveSpy.mock.calls[1]?.[1]).toEqual({ forceOverwrite: true });

    // 动作 B：脏状态下跨标签页广播 -> 再次弹出冲突弹窗 -> 点「加载最新」恢复
    fireEvent.click(screen.getByRole('button', { name: '添加场景定位' }));
    const remoteV5 = { ...remoteBook, revision: 5, pages: [{ ...remotePage, title: '远端第5版' }] };
    loadSpy.mockResolvedValueOnce({ books: [remoteV5], syncedToServer: true });
    crossTabListener!({ type: 'book-saved', bookId: 'book-sync-1', revision: 5, updatedAt: Date.now() + 500 });
    await waitFor(() => {
      expect(screen.getByRole('alertdialog')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: '加载最新' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(notify).toHaveBeenCalledWith('已加载最新内容');
    });

    // 动作 C：另存为副本 -> 新建副本作品并清除冲突态
    fireEvent.click(screen.getByRole('button', { name: '添加场景定位' }));
    crossTabListener!({ type: 'book-saved', bookId: 'book-sync-1', revision: 6, updatedAt: Date.now() + 600 });
    await waitFor(() => {
      expect(screen.getByRole('alertdialog')).toBeTruthy();
    });
    saveSpy.mockImplementationOnce(async (bookArg) => ({
      ok: true,
      book: { ...bookArg, revision: 1 },
      syncedToServer: true,
    }));
    fireEvent.click(screen.getByRole('button', { name: '另存为副本' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(notify).toHaveBeenCalledWith(expect.stringContaining('已另存为副本'));
    });

    // 3. templates-changed 跨标签页广播刷新自定义模板列表
    saveCustomComicTemplate('跨标签新模板', [
      {
        id: 't-cross-1',
        name: '格1',
        points: rectToPolygon(0.02, 0.02, 0.96, 0.96),
        rotation: 0,
        zIndex: 1,
        borderColor: '#111827',
        borderWidth: 3,
        backgroundColor: '#f8fafc',
        prompt: '',
        negativePrompt: '',
        anchors: [],
        useCoords: true,
      },
    ]);
    crossTabListener!({ type: 'templates-changed', updatedAt: Date.now() });
    await waitFor(async () => {
      const tplList = await executeAgentCommand('list_comic_templates', {}, true) as {
        custom: Array<{ label: string }>;
      };
      expect(tplList.custom.some(item => item.label === '跨标签新模板')).toBe(true);
    });
  });

  it('wires custom asset AI metadata into asset library, bubble anchor editor (12 shapes + custom asset), storyboard request, and polygon preservation', async () => {
    const customBubble: comicAssets.ComicCustomAsset = {
      id: 'asset-bubble-1',
      kind: 'bubble',
      name: '电波锯齿泡',
      url: 'data:image/png;base64,iVBORw0KGgo=',
      mimeType: 'image/png',
      sizeBytes: 120,
      width: 300,
      height: 200,
      aiPromptTags: 'jagged speech bubble, radio static',
      aiDescription: '用于电话或广播对白',
      tags: ['radio', 'sfx'],
      createdAt: 1,
    };
    vi.spyOn(comicAssets, 'fetchComicAssets').mockResolvedValue([customBubble]);
    const updateAssetSpy = vi.spyOn(comicAssets, 'updateComicAsset').mockResolvedValue([
      { ...customBubble, aiPromptTags: 'spiked speech bubble, electric' },
    ]);

    const slantedPts = [
      { x: 0.04, y: 0.04 },
      { x: 0.96, y: 0.04 },
      { x: 0.96, y: 0.42 },
      { x: 0.04, y: 0.50 },
    ];
    const planSpy = vi.spyOn(promptAgentService, 'planComicStoryboard').mockResolvedValue({
      title: '斜切电波页',
      layoutHint: 'slanted manga panels',
      guidePanels: [
        {
          label: '第 1 格',
          summary: '接听电话',
          visualNote: 'close-up, phone',
          x: 0.04,
          y: 0.04,
          width: 0.92,
          height: 0.46,
          points: slantedPts,
          bleed: true,
          inset: false,
          borderless: true,
          speedlines: true,
          fillColor: '#111827',
          meta: { customTag: 'keep-me' },
        },
      ],
      anchors: [
        {
          kind: 'bubble',
          label: '电话对白',
          prompt: '',
          negativePrompt: '',
          x: 0.6,
          y: 0.25,
          enabled: true,
          bubbleShape: 'concentration',
          bubbleText: '喂？',
          customAssetId: 'asset-bubble-1',
          aiPromptTags: 'radio static bubble',
        },
      ],
    });

    renderStudio();
    await waitFor(() => {
      expect(comicAssets.fetchComicAssets).toHaveBeenCalled();
    });

    // 步骤 3 素材库：显示 AI 徽标并支持编辑保存 AI 识别字段
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    fireEvent.click(screen.getByRole('button', { name: /^素材库/ }));
    expect(screen.getByText('电波锯齿泡')).toBeTruthy();
    expect(screen.getByText('AI')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '编辑素材 电波锯齿泡' }));
    fireEvent.change(screen.getByRole('textbox', { name: '英文生图特征词' }), {
      target: { value: 'spiked speech bubble, electric' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => {
      expect(updateAssetSpy).toHaveBeenCalledWith('asset-bubble-1', expect.objectContaining({
        aiPromptTags: 'spiked speech bubble, electric',
        aiDescription: '用于电话或广播对白',
        tags: ['radio', 'sfx'],
      }));
    });

    // 步骤 2 AI 整页：先在画风「生图规格」切到 AI 整页，再进入分镜页向 storyboard 请求传入 customAssets 摘要，并保留斜切 points/样式 与 customAssetId/aiPromptTags
    fireEvent.click(screen.getByRole('tab', { name: /^设定/ }));
    fireEvent.click(within(screen.getByRole('group', { name: '创作模式' })).getByRole('button', { name: 'AI 整页' }));
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.change(screen.getByRole('textbox', { name: '漫画整页剧情描述' }), {
      target: { value: '接听神秘电话' },
    });
    fireEvent.click(screen.getByRole('button', { name: /AI 编排分镜与定位点/ }));

    await waitFor(() => {
      expect(planSpy).toHaveBeenCalledTimes(1);
    });
    expect(planSpy.mock.calls[0][0].customAssets).toEqual([
      expect.objectContaining({
        id: 'asset-bubble-1',
        name: '电波锯齿泡',
        aiPromptTags: 'spiked speech bubble, electric',
        aiDescription: '用于电话或广播对白',
      }),
    ]);

    // 验证气泡锚点编辑器支持展开全部 12 种内置样式 + 自定义气泡选择 + 识别词编辑
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '选择自定义气泡 电波锯齿泡' })).toBeTruthy();
    });
    const customBtn = screen.getByRole('button', { name: '选择自定义气泡 电波锯齿泡' });
    expect(customBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /更多样式/ }));
    expect(screen.getByRole('button', { name: '意识放射' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '心理双线' })).toBeTruthy();
    const tagsInput = screen.getByRole('textbox', { name: '气泡英文生图特征词' }) as HTMLInputElement;
    expect(tagsInput.value).toBe('radio static bubble');

    // 验证 apply_comic_storyboard 完整保留 points、bleed、borderless、speedlines、fillColor、meta 与锚点字段
    await executeAgentCommand('apply_comic_storyboard', {
      title: '代理斜切页',
      guidePanels: [
        {
          label: '斜格',
          summary: '测试斜格',
          x: 0.04,
          y: 0.04,
          width: 0.92,
          height: 0.46,
          points: slantedPts,
          bleed: true,
          borderless: true,
          speedlines: true,
          fillColor: '#111827',
          meta: { ext: 1 },
        },
      ],
      anchors: [
        {
          kind: 'bubble',
          label: '代理气泡',
          prompt: '',
          x: 0.5,
          y: 0.3,
          bubbleShape: 'double-strokes',
          bubbleText: '收到',
          customAssetId: 'asset-bubble-1',
          aiPromptTags: 'double outline bubble',
        },
      ],
    }, false);

    const listed = await executeAgentCommand('list_comic_anchors', {}, true) as {
      anchors: Array<{ label: string; bubbleText?: string }>;
    };
    expect(listed.anchors.map(a => a.label)).toEqual(['代理气泡']);
    await waitFor(() => {
      const tagsAfterAgent = screen.getByRole('textbox', { name: '气泡英文生图特征词' }) as HTMLInputElement;
      expect(tagsAfterAgent.value).toBe('double outline bubble');
    });
  });

  it('disables seed editing when the shared force-empty-seed preference is on', () => {
    renderStudio({ forceEmptySeed: true, onForceEmptySeedChange: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: /^高级生图参数/ }));
    const forceSwitch = screen.getByRole('switch', { name: '强制置空' });
    expect(forceSwitch.getAttribute('aria-checked')).toBe('true');
    const seedInput = screen.getByRole('spinbutton', { name: '种子' }) as HTMLInputElement;
    expect(seedInput.disabled).toBe(true);
    expect(seedInput.value).toBe('');
    expect(seedInput.getAttribute('placeholder')).toBe('已强制置空 (随机)');
    expect(screen.queryByRole('button', { name: '随机 Seed' })).toBeNull();
  });

  it('exposes canvas & layout settings popover, book-spec modal (margins, split gutters, RTL/LTR), export popover, and freehand slice without an options bar', () => {
    renderStudio();

    // 顶栏「导出」弹层包含倍率、格式与导出当前页 / 整话 ZIP
    fireEvent.click(screen.getByRole('button', { name: '导出' }));
    const exportDialog = screen.getByRole('dialog', { name: '导出' });
    expect(within(exportDialog).getByRole('button', { name: '2×' })).toBeTruthy();
    expect(within(exportDialog).getByRole('button', { name: 'WebP' })).toBeTruthy();
    expect(within(exportDialog).getByRole('button', { name: /导出当前页/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '导出' }));

    // 右上角齿轮打开「画布与版式设置」浮层：上区实时版式 + 下区 5 个画布辅助开关
    fireEvent.click(screen.getByRole('button', { name: '画布与版式设置' }));
    const layoutDialog = screen.getByRole('dialog', { name: '画布与版式设置' });
    expect(within(layoutDialog).getAllByRole('switch')).toHaveLength(6);
    const snapSwitch = within(layoutDialog).getByRole('switch', { name: '边缘与网格吸附' });
    expect(snapSwitch.getAttribute('aria-checked')).toBe('true');
    expect(within(layoutDialog).getByRole('switch', { name: '自动避让重叠画格' }).getAttribute('aria-checked')).toBe('true');
    const freeVertexSwitch = within(layoutDialog).getByRole('switch', { name: '允许自由扯顶点与旋转' });
    expect(freeVertexSwitch.getAttribute('aria-checked')).toBe('false');
    expect(within(layoutDialog).getByRole('slider', { name: '页边距' })).toBeTruthy();
    expect(within(layoutDialog).getByRole('slider', { name: '格间距' })).toBeTruthy();
    expect(within(layoutDialog).getByRole('button', { name: /纸张画幅与作品名/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '画布与版式设置' }));

    // 从顶栏面包屑（作品菜单）打开「作品规格设置」弹窗调整页边距、拆分格间距与阅读方向
    fireEvent.click(screen.getByRole('button', { name: '切换页面与作品' }));
    const breadcrumbDialog = screen.getByRole('dialog', { name: '页面与作品' });
    fireEvent.click(within(breadcrumbDialog).getByRole('button', { name: /作品规格/ }));
    const specDialog = screen.getByRole('dialog', { name: '作品规格设置' });
    expect(within(specDialog).getByRole('slider', { name: '页边距' })).toBeTruthy();
    expect(within(specDialog).getByRole('button', { name: '右 → 左（日漫）' }).getAttribute('aria-pressed')).toBe('true');

    // 拆分横/竖格间距并分别调整
    fireEvent.click(within(specDialog).getByRole('button', { name: '拆分横竖格间距' }));
    expect(within(specDialog).getByRole('slider', { name: '横向格间距' })).toBeTruthy();
    expect(within(specDialog).getByRole('slider', { name: '纵向格间距' })).toBeTruthy();

    // 调整页边距并保存规格触发当前页规整
    fireEvent.change(within(specDialog).getByRole('slider', { name: '页边距' }), { target: { value: '6' } });
    fireEvent.click(within(specDialog).getByRole('button', { name: '保存规格' }));
    expect(screen.queryByRole('dialog', { name: '作品规格设置' })).toBeNull();

    // 进入分镜步选中第 1 格：普通矩形默认隐藏旋转把手，单格样式收进当前格 ⋮ 菜单
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    expect(screen.queryByRole('button', { name: '旋转分镜格' })).toBeNull();
    // 选中分镜的四条边把手按方向显示缩放光标：上下边 ↑↓，左右边 ←→，不再一律十字移动
    expect(screen.getByRole('button', { name: '拖动第 1 条边调大小' }).className).toContain('cursor-ns-resize');
    expect(screen.getByRole('button', { name: '拖动第 2 条边调大小' }).className).toContain('cursor-ew-resize');
    expect(screen.getByRole('button', { name: '拖动第 3 条边调大小' }).className).toContain('cursor-ns-resize');
    expect(screen.getByRole('button', { name: '拖动第 4 条边调大小' }).className).toContain('cursor-ew-resize');

    fireEvent.click(screen.getByRole('button', { name: '分镜格更多操作' }));
    expect(screen.getByRole('slider', { name: '画格边框粗细' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: '画格旋转角度' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '分镜格更多操作' }));

    // 切格回归自由划线：不再渲染正交/自由切换与「横2」等分选项条
    fireEvent.click(screen.getByRole('button', { name: '切分画格' }));
    expect(screen.getByRole('button', { name: '切分画格' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: '正交直切' })).toBeNull();
    expect(screen.queryByRole('button', { name: '横2' })).toBeNull();
    expect(screen.queryByRole('toolbar', { name: '工具选项' })).toBeNull();
  });

  it('syncs live margin, gutter, and reading direction from the layout popover to the active page and book spec', () => {
    renderStudio();

    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    const marginGuideSelector = 'rect[stroke-dasharray="5 4"]';
    const initialGuide = stage.querySelector<SVGRectElement>(marginGuideSelector);
    expect(initialGuide).toBeTruthy();
    const initialGuideX = Number(initialGuide!.getAttribute('x'));

    fireEvent.click(screen.getByRole('button', { name: '画布与版式设置' }));
    const layoutDialog = screen.getByRole('dialog', { name: '画布与版式设置' });

    // 页边距滑块实时驱动当前画布页边距安全框（4% → 6%）
    const marginSlider = within(layoutDialog).getByRole('slider', { name: '页边距' }) as HTMLInputElement;
    fireEvent.change(marginSlider, { target: { value: '6' } });
    expect(marginSlider.value).toBe('6');
    const nextGuide = stage.querySelector<SVGRectElement>(marginGuideSelector);
    expect(Number(nextGuide!.getAttribute('x'))).toBeGreaterThan(initialGuideX);

    // 格间距与阅读方向实时同步到当前页与活动作品规格
    const gutterSlider = within(layoutDialog).getByRole('slider', { name: '格间距' }) as HTMLInputElement;
    fireEvent.change(gutterSlider, { target: { value: '24' } });
    expect(gutterSlider.value).toBe('24');

    const ltrButton = within(layoutDialog).getByRole('button', { name: '左→右' });
    fireEvent.click(ltrButton);
    expect(ltrButton.getAttribute('aria-pressed')).toBe('true');

    const cachedBooks = readLocalBookshelfCache();
    const activeBook = cachedBooks.find(book => book.id === 'default-sketchbook') || cachedBooks[0];
    expect(activeBook).toBeTruthy();
    expect(activeBook!.spec).toMatchObject({
      marginX: 0.06,
      marginY: 0.06,
      gutterX: 24,
      gutterY: 24,
      gutterLinked: true,
      readingDirection: 'ltr',
    });
    expect(activeBook!.pages[0]).toMatchObject({
      marginX: 0.06,
      marginY: 0.06,
      gutterX: 24,
      gutterY: 24,
      gutterPx: 24,
      readingDirection: 'ltr',
    });

    // 底部入口关闭浮层并打开编辑态「作品规格」弹窗，带入刚才的实时版式
    fireEvent.click(within(layoutDialog).getByRole('button', { name: /纸张画幅与作品名/ }));
    expect(screen.queryByRole('dialog', { name: '画布与版式设置' })).toBeNull();
    const specDialog = screen.getByRole('dialog', { name: '作品规格设置' });
    expect((within(specDialog).getByRole('slider', { name: '页边距' }) as HTMLInputElement).value).toBe('6');
    expect(within(specDialog).getByRole('button', { name: '左 → 右（条漫）' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('supports dragging the inspector width with min clamp, persistence, and double-click reset', () => {
    renderStudio();
    const handle = screen.getByRole('button', { name: '调整属性面板宽度' });
    const pane = handle.parentElement as HTMLElement;
    expect(pane.style.width).toBe('360px');

    // 向左拖宽并写入本地偏好
    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 800 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 700 }));
    fireEvent(window, new MouseEvent('pointerup'));
    expect(pane.style.width).toBe('460px');
    expect(localStorage.getItem('nai_comic_inspector_width')).toBe('460');

    // 向右拖过窄时钳制在最小宽度 300px
    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 800 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 1400 }));
    fireEvent(window, new MouseEvent('pointerup'));
    expect(pane.style.width).toBe('300px');
    expect(localStorage.getItem('nai_comic_inspector_width')).toBe('300');

    // 双击恢复响应式默认宽度并清除持久化
    fireEvent.doubleClick(handle);
    expect(pane.style.width).toBe('360px');
    expect(localStorage.getItem('nai_comic_inspector_width')).toBeNull();
  });

  it('places the desktop tool rail inside the top toolbar and the creation mode inside the inspector without duplicate DOM', () => {
    renderStudio();
    const header = screen.getByRole('banner');
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    expect(header.contains(rail)).toBe(true);
    expect(screen.getAllByRole('toolbar', { name: '漫画画布工具' })).toHaveLength(1);
    // 顶栏工具条只有 6 颗核心工具
    expect(within(rail).getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual([
      '选择与移动',
      '分镜模板',
      '添加分镜格',
      '切分画格',
      '添加气泡',
      '添加文字',
    ]);
    for (const label of ['选择与移动', '分镜模板', '添加分镜格', '切分画格', '添加气泡', '添加文字']) {
      expect(within(header).getAllByRole('button', { name: label })).toHaveLength(1);
      expect(screen.getAllByRole('button', { name: label })).toHaveLength(1);
    }
    expect(screen.queryByRole('button', { name: '更多画布工具' })).toBeNull();
    expect(screen.queryByRole('toolbar', { name: '工具选项' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'PS 图层面板' })).toBeNull();

    const modeGroup = screen.getByRole('group', { name: '创作模式' });
    expect(within(modeGroup).getByRole('button', { name: '逐格' })).toBeTruthy();
    expect(within(modeGroup).getByRole('button', { name: 'AI 整页' })).toBeTruthy();
    expect(within(header).queryByRole('group', { name: '创作模式' })).toBeNull();
    expect(within(header).queryByRole('button', { name: '逐格' })).toBeNull();
    expect(within(header).queryByRole('button', { name: 'AI 整页' })).toBeNull();
  });

  it('keeps the floating bottom tool dock with mobile edit button under the mobile viewport', () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    try {
      renderStudio();
      fireEvent(window, new Event('resize'));
      const header = screen.getByRole('banner');
      expect(within(header).queryByRole('button', { name: '更多画布工具' })).toBeNull();
      expect(within(header).queryByRole('toolbar', { name: '漫画画布工具' })).toBeNull();
      const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
      expect(header.contains(rail)).toBe(false);
      expect(screen.getAllByRole('toolbar', { name: '漫画画布工具' })).toHaveLength(1);
      expect(within(rail).queryByRole('button', { name: '更多画布工具' })).toBeNull();
      expect(within(rail).getByRole('button', { name: '编辑' })).toBeTruthy();
      for (const label of ['选择与移动', '分镜模板', '添加分镜格', '切分画格', '添加气泡', '添加文字']) {
        expect(within(rail).getByRole('button', { name: label })).toBeTruthy();
      }
      expect(within(rail).getAllByRole('button')).toHaveLength(7);
      expect(screen.queryByRole('toolbar', { name: '工具选项' })).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
    }
  });

  it('keeps the third inspector tab named 后期 and reorders overlay layers with undo history', async () => {
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({ ok: true, book, syncedToServer: true }));
    renderStudio();
    const layersTab = screen.getByRole('tab', { name: /^后期/ });
    expect(layersTab.textContent).toBe('后期');
    fireEvent.click(layersTab);
    expect(layersTab.getAttribute('aria-selected')).toBe('true');

    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    for (const label of ['添加气泡', '添加文字', '添加贴纸', '添加图片']) {
      expect(within(inspectorAside).getByRole('button', { name: label })).toBeTruthy();
    }

    // 依次添加文字与气泡：列表按真实 z-order（顶层在上）排列
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '添加文字' }));
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '添加气泡' }));
    const rows = () => Array.from(inspectorAside.querySelectorAll<HTMLElement>('[data-overlay-kind]'));
    const readOverlayOrder = () => rows().map(row => row.dataset.overlayKind);
    const readStackOrder = () => readLocalBookshelfCache()
      .flatMap(book => book.pages)
      .map(page => (page.layerStack || [])
        .filter(node => node.kind === 'bubble' || node.kind === 'text')
        .map(node => node.kind))
      .find(order => order.length === 2);
    expect(readOverlayOrder()).toEqual(['bubble', 'text']);

    // 顶层行不可上移、底层行不可下移
    expect((within(rows()[0]).getByRole('button', { name: '上移一层' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(rows()[1]).getByRole('button', { name: '下移一层' }) as HTMLButtonElement).disabled).toBe(true);

    // 底层气泡上移一层：与相邻文字节点交换真实 layerStack 顺序并写入撤销历史
    fireEvent.click(within(rows()[1]).getByRole('button', { name: '上移一层' }));
    expect(readOverlayOrder()).toEqual(['text', 'bubble']);
    await waitFor(() => expect(readStackOrder()).toEqual(['bubble', 'text']));

    // 撤销恢复原始前后遮挡顺序
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect(readOverlayOrder()).toEqual(['bubble', 'text']);
    await waitFor(() => expect(readStackOrder()).toEqual(['text', 'bubble']));
  });

  it('places the creation mode inside the style generation spec and keeps the style tab after switching mode', () => {
    renderStudio();
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');
    const stepTablist = screen.getByRole('tablist', { name: '漫画创作步骤' });
    expect(stepTablist.parentElement?.children.length).toBe(1);
    expect(within(stepTablist).getAllByRole('tab')).toHaveLength(3);
    const specSection = screen.getByText('生成方式').closest('section') as HTMLElement;
    const modeGroup = within(specSection).getByRole('group', { name: '创作模式' });
    expect(screen.getAllByRole('group', { name: '创作模式' })).toHaveLength(1);
    expect(stepTablist.contains(modeGroup)).toBe(false);
    fireEvent.click(within(modeGroup).getByRole('button', { name: 'AI 整页' }));
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');
    const modeGroupAfter = within(specSection).getByRole('group', { name: '创作模式' });
    expect(within(modeGroupAfter).getByRole('button', { name: 'AI 整页' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('aligns the top toolbar rail to the canvas center and clamps within the center track', () => {
    renderStudio();
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    const inner = rail.parentElement as HTMLElement;
    const track = inner.parentElement as HTMLElement;
    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    const canvas = stage.closest('[class~="@container"]') as HTMLElement;
    expect(track.className).toContain('flex-1');
    expect(inner.className).toContain('inline-flex');
    expect(canvas).toBeTruthy();
    expect(inner.style.transform).toBe('');

    const rect = (left: number, width: number) => ({ left, width } as DOMRect);
    inner.getBoundingClientRect = () => rect(0, 300);
    track.getBoundingClientRect = () => rect(200, 600);
    canvas.getBoundingClientRect = () => rect(260, 600);
    fireEvent(window, new Event('resize'));
    expect(inner.style.transform).toBe('translateX(60px)');

    track.getBoundingClientRect = () => rect(200, 400);
    inner.getBoundingClientRect = () => rect(200, 320);
    canvas.getBoundingClientRect = () => rect(400, 600);
    fireEvent(window, new Event('resize'));
    expect(inner.style.transform).toBe('translateX(36px)');
  });

  it('keeps default page titles aligned with page order after reordering pages', () => {
    renderStudio();
    const pageStrip = screen.getByLabelText('作品组漫画列表');
    fireEvent.click(within(pageStrip).getByRole('button', { name: '新建页' }));
    fireEvent.click(within(pageStrip).getByRole('button', { name: '新建页' }));
    const breadcrumb = screen.getByRole('button', { name: '切换页面与作品' });
    expect(breadcrumb.textContent).toContain('速写单页集');
    expect(breadcrumb.textContent).toContain('3/3');
    expect(breadcrumb.textContent).not.toContain('第 3 页');

    // 「页面与作品」弹层不再提供页标题输入框，缩略图仅展示两位页码
    fireEvent.click(breadcrumb);
    const pagesDialog = screen.getByRole('dialog', { name: '页面与作品' });
    expect(within(pagesDialog).queryByRole('textbox', { name: '漫画页标题' })).toBeNull();
    expect(within(pagesDialog).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(pagesDialog).queryByText(/^第 \d+ 页$/)).toBeNull();
    expect(within(pagesDialog).getByText('03')).toBeTruthy();

    // 打开书架把第 2 页后移到第 3 位：原第 3 页移到第 2 位，其默认标题必须跟随页序
    fireEvent.click(within(pagesDialog).getByRole('button', { name: /打开书架/ }));
    const shelf = screen.getByRole('dialog', { name: '漫画书架与整话阅读' });
    fireEvent.click(within(shelf).getByRole('button', { name: '后移第 2 页' }));
    expect(within(shelf).getAllByText(/^第 \d+ 页$/).map(node => node.textContent)).toEqual(['第 2 页', '第 3 页']);
    expect(breadcrumb.textContent).toContain('速写单页集');
    expect(breadcrumb.textContent).toContain('2/3');
    expect(breadcrumb.textContent).not.toContain('第 2 页');
  });

  it('shows compact precise reference under the style chain picker without a redundant section label and keeps vibe references hidden on V5', () => {
    renderStudio();
    const stylePicker = screen.getByRole('button', { name: '选择风格串' });
    const preciseReference = screen.getByRole('button', { name: '选择精准参考' });
    expect(screen.queryByText('参考选择')).toBeNull();
    expect(screen.getByText('未选择参考图')).toBeTruthy();
    expect(stylePicker.compareDocumentPosition(preciseReference) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: '选择氛围参考' })).toBeNull();
  });

  it('shows a presence marker and compact token count on a non-empty positive prompt while keeping the negative prompt collapsed', () => {
    renderStudio();
    const positiveField = screen.getByRole('combobox', { name: '全页公共画风提示词' });
    expect(screen.queryByRole('combobox', { name: '全页公共负面词' })).toBeNull();
    fireEvent.change(positiveField, { target: { value: 'masterpiece, best quality' } });
    const positiveToggle = screen.getByRole('button', { name: /^正面词/ });
    expect(document.querySelector('[data-prompt-presence="positive"]')).toBeTruthy();
    expect(positiveToggle.textContent).toContain('2 词');
    // 负面词保持默认折叠，点击标题行展开后才有输入框并显示蓝点与词条数
    const negativeToggle = screen.getByRole('button', { name: /^负面词/ });
    expect(negativeToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(negativeToggle);
    expect(negativeToggle.getAttribute('aria-expanded')).toBe('true');
    const negativeField = screen.getByRole('combobox', { name: '全页公共负面词' });
    fireEvent.change(negativeField, { target: { value: 'lowres, bad anatomy, text' } });
    expect(document.querySelector('[data-prompt-presence="negative"]')).toBeTruthy();
    expect(negativeToggle.textContent).toContain('3 词');
  });

  it('keeps the page-strip toggle fixed in the toolbar and places add/import icons in the strip header', () => {
    renderStudio();
    const breadcrumb = screen.getByRole('button', { name: '切换页面与作品' });
    const toolbar = breadcrumb.closest('header') as HTMLElement;
    const strip = screen.getByLabelText('作品组漫画列表');

    // 页条开关固定在顶栏左侧，页条标题行只保留新建/样式/导入三个图标入口
    const closeToggle = within(toolbar).getByRole('button', { name: '收起漫画页条' });
    expect(within(strip).queryByRole('button', { name: '收起漫画页条' })).toBeNull();
    expect(within(strip).getByRole('button', { name: '新建页' })).toBeTruthy();
    expect(within(strip).getByRole('button', { name: '选择新建页样式' })).toBeTruthy();
    expect(within(strip).getByRole('button', { name: '导入插页' })).toBeTruthy();

    fireEvent.click(closeToggle);
    expect(screen.queryByLabelText('作品组漫画列表')).toBeNull();
    const openToggle = within(toolbar).getByRole('button', { name: '展开漫画页条' });
    fireEvent.click(openToggle);
    expect(screen.getByLabelText('作品组漫画列表')).toBeTruthy();
    expect(within(toolbar).getByRole('button', { name: '收起漫画页条' })).toBeTruthy();
  });

  it('collapses positive prompt by scheme A rules, persists style tab fold state across tab switches, and resets override on page change', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    const mixedChain: PromptChain = {
      ...mockChains[0],
      id: 'style-mixed',
      name: '带人物混写画风',
      basePrompt: 'artist:example, anime coloring, 1girl, silver hair, sailor uniform',
    };
    render(
      <ConfirmDialogProvider>
        <ComicStudio chains={[mockChains[0], mixedChain]} notify={vi.fn()} />
      </ConfirmDialogProvider>,
    );

    const positiveToggle = () => screen.getByRole('button', { name: /^正面词/ });
    const negativeToggle = () => screen.getByRole('button', { name: /^负面词/ });
    const advancedToggle = () => screen.getByRole('button', { name: /^高级生图参数/ });

    // 空白新页：正面词按方案 A 默认展开；负面词与高级参数默认折叠
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('true');
    expect(negativeToggle().getAttribute('aria-expanded')).toBe('false');
    expect(advancedToggle().getAttribute('aria-expanded')).toBe('false');

    // 套用无角色词的风格串后，正面词回到方案 A 自动折叠
    fireEvent.click(screen.getByRole('button', { name: '选择风格串' }));
    fireEvent.click(screen.getByRole('button', { name: /清透日漫风/ }));
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('false');

    // 手动展开正面词、展开负面词与高级参数后，切走再切回页签：折叠状态保持
    fireEvent.click(positiveToggle());
    fireEvent.click(negativeToggle());
    fireEvent.click(advancedToggle());
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('true');
    expect(negativeToggle().getAttribute('aria-expanded')).toBe('true');
    expect(advancedToggle().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('tab', { name: /^设定/ }));
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('true');
    expect(negativeToggle().getAttribute('aria-expanded')).toBe('true');
    expect(advancedToggle().getAttribute('aria-expanded')).toBe('true');

    // 切换漫画页（新建页继承无告警风格串）时重置正面词手动覆盖，重新按方案 A 折叠
    // 先刷写防抖中的书架草稿，确保新建页从最新页面继承风格串
    fireEvent(window, new Event('pagehide'));
    fireEvent.click(screen.getByRole('button', { name: '新建页' }));
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('false');

    // 手动收起后套用带角色词的风格串：防呆告警从 0 变 >0，自动展开正面词并显示警示徽章
    fireEvent.click(positiveToggle());
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(positiveToggle());
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: '选择风格串' }));
    fireEvent.click(screen.getByRole('button', { name: /带人物混写画风/ }));
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('true');
    expect(within(positiveToggle()).getByTitle('含 3 项非画风词')).toBeTruthy();
    expect(positiveToggle().textContent).toContain('5 词');
  });

  it('syncs page background both ways from the style spec, echoes status on the generate bar, and wires the AI assistant capsule', async () => {
    renderStudio();
    const stageEl = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;

    // 逐格模式：画风「页面底色」切黑底回忆杀 → 画布底色与 AI 格缝同步落盘，页条缩略图同呈深底
    fireEvent.click(screen.getByRole('button', { name: '黑底' }));
    expect(screen.getByRole('button', { name: '黑底' }).getAttribute('aria-pressed')).toBe('true');
    expect(stageEl.style.backgroundColor).toBe('rgb(15, 23, 42)');
    // 切回白底常规恢复
    fireEvent.click(screen.getByRole('button', { name: '白底' }));
    expect(stageEl.style.backgroundColor).toBe('rgb(255, 255, 255)');

    // V5 档位直切 Medium 后步数锁定 14 的因果就近可见（高级参数摘要与底部状态回显同步）
    fireEvent.click(screen.getByRole('button', { name: /Medium \(14步\)/ }));
    fireEvent.click(screen.getByRole('button', { name: '黑白网点漫' }));
    // 先填写全页画风，让底栏信息行的警告让位给状态回显。
    fireEvent.change(screen.getByRole('combobox', { name: '全页公共画风提示词' }), { target: { value: 'artist:example, clean manga' } });
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    const statusEcho = screen.getByRole('button', { name: '逐格 · V5 Medium · 黑白' });
    expect(statusEcho).toBeTruthy();
    fireEvent.click(statusEcho);
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');

    // 设定页切黑底后进入 AI 整页：底色沿用，整页出图设置不再重复底色控件
    fireEvent.click(screen.getByRole('button', { name: '黑底' }));
    expect(stageEl.style.backgroundColor).toBe('rgb(15, 23, 42)');
    fireEvent.click(within(screen.getByRole('group', { name: '创作模式' })).getByRole('button', { name: 'AI 整页' }));
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    expect(screen.getByRole('button', { name: '配置漫画 AI 编排模型' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^整页出图/ }));
    expect(screen.queryByText('页面底色')).toBeNull();
    expect(stageEl.style.backgroundColor).toBe('rgb(8, 8, 10)');
    // 黑白模式未生成引导格同步叠加网点纸纹理，页条缩略图在快照同步后同呈网点
    expect(document.querySelectorAll('[data-halftone-overlay="guide"]').length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(document.querySelector('[data-halftone-thumb="guide"]')).toBeTruthy();
    }, { timeout: 3000 });

    // 回设定页确认底色已同步为黑底（AI 模式以格缝风格为准、逐格以页面底色为准，同源一致）
    fireEvent.click(screen.getByRole('tab', { name: /^设定/ }));
    expect(screen.getByRole('button', { name: '黑底' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('offers next-step navigation, post-processing bubble detection, and confirms clearing the AI page image', async () => {
    const base = createInitialComicDraft();
    saveComicDraft({
      ...base,
      creationMode: 'ai-page',
      globalBasePrompt: 'artist:example, clean manga',
      aiPage: {
        ...base.aiPage,
        guidePanels: createGuidePanelsFromTemplate('two-horizontal'),
        generatedPageImage: { url: 'data:image/png;base64,iVBORw0KGgo=', width: 832, height: 1216 },
      },
    });
    renderStudio();

    expect(screen.getByRole('tab', { name: /^分镜/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '下一步：后期' }));
    expect(screen.getByRole('tab', { name: /^后期/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: /重新生成整页/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /回到分镜/ })).toBeTruthy();
    const detectButton = screen.getByRole('button', { name: '识别空白气泡' }) as HTMLButtonElement;
    expect(detectButton.disabled).toBe(false);

    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '清成图' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('清空当前页成图？')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByText('成图精修')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '清成图' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: '清空成图' }));
    await waitFor(() => expect(screen.queryByText('成图精修')).toBeNull());
    expect(screen.queryByRole('button', { name: '清成图' })).toBeNull();
  });

  it('disables bubble detection in post-processing until an AI page image exists', () => {
    saveComicDraft({ ...createInitialComicDraft(), creationMode: 'ai-page' });
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    const detectButton = screen.getByRole('button', { name: '识别空白气泡' }) as HTMLButtonElement;
    expect(detectButton.disabled).toBe(true);
    expect(screen.getByText('先生成画面后可识别空白气泡')).toBeTruthy();
  });

  it('加格拖拽经 stageRef 冒泡到 scrollRef 只提交一次（逐格模式）', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string; width: number; height: number; panels: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
    }>;
    const { pageId, panels: initialPanels } = await read();
    await executeAgentCommand('apply_comic_template', { pageId, templateId: 'grid-2x2', mode: 'manual' }, false);
    const panelsBeforeDelete = (await read()).panels;
    expect(panelsBeforeDelete).toHaveLength(4);
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    const deleteIndex = 0;
    fireEvent.click(screen.getByRole('button', { name: `切换到第 ${deleteIndex + 1} 格` }));
    fireEvent.keyDown(window, { key: 'Delete' });
    const beforeDrag = (await read()).panels;
    expect(beforeDrag).toHaveLength(3);
    const removedPanel = panelsBeforeDelete[deleteIndex];
    const xs = removedPanel.points.map(p => p.x);
    const ys = removedPanel.points.map(p => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    fireEvent.click(within(rail).getByRole('button', { name: '添加分镜格' }));

    const pointer = (type: string, nx: number, ny: number) => {
      fireEvent(stage, new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: nx * 1000,
        clientY: ny * 1000,
        altKey: true,
      }));
    };
    // stageRef 的 pointerup 冒泡到 scrollRef：旧实现会提交两次
    pointer('pointerdown', minX + 0.02, minY + 0.02);
    pointer('pointermove', maxX - 0.02, maxY - 0.02);
    pointer('pointerup', maxX - 0.02, maxY - 0.02);
    expect((await read()).panels).toHaveLength(4);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await read()).panels).toHaveLength(3);
    expect((await read()).panels.map(p => p.id).sort()).toEqual(beforeDrag.map(p => p.id).sort());
    // 初始默认页未被这组操作误改
    expect(initialPanels.length).toBeGreaterThan(0);
  });

  it('加格单击空白填白只创建一个画格，撤销一步即完整还原', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string; panels: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
    }>;
    const { pageId } = await read();
    await executeAgentCommand('apply_comic_template', { pageId, templateId: 'grid-2x2', mode: 'manual' }, false);
    const panelsBefore = (await read()).panels;
    expect(panelsBefore).toHaveLength(4);
    const target = panelsBefore[0];
    const xs = target.points.map(p => p.x);
    const ys = target.points.map(p => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;

    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    fireEvent.keyDown(window, { key: 'Delete' });
    expect((await read()).panels).toHaveLength(3);

    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    fireEvent.click(within(rail).getByRole('button', { name: '添加分镜格' }));
    const click = (type: string) => fireEvent(stage, new MouseEvent(type, {
      bubbles: true,
      button: 0,
      clientX: cx * 1000,
      clientY: cy * 1000,
      altKey: true,
    }));
    click('pointerdown');
    click('pointerup');
    expect((await read()).panels).toHaveLength(4);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await read()).panels).toHaveLength(3);
  });

  it('加格拖拽经 stageRef 冒泡到 scrollRef 只提交一次（AI 整页模式）', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      creationMode: string; guidePanels: Array<{ id: string }>;
    }>;
    await read();
    await executeAgentCommand('apply_comic_storyboard', {
      title: 'AI 加格回归',
      guidePanels: [
        { label: '第 1 格', summary: '', x: 0.04, y: 0.04, width: 0.40, height: 0.30 },
        { label: '第 2 格', summary: '', x: 0.52, y: 0.04, width: 0.40, height: 0.30 },
      ],
    }, false);
    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    fireEvent.click(within(rail).getByRole('button', { name: '添加分镜格' }));
    const before = await read();
    expect(before.creationMode).toBe('ai-page');
    expect(before.guidePanels).toHaveLength(2);
    const pointer = (type: string, nx: number, ny: number) => {
      fireEvent(stage, new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: nx * 1000,
        clientY: ny * 1000,
        altKey: true,
      }));
    };
    pointer('pointerdown', 0.20, 0.55);
    pointer('pointermove', 0.70, 0.85);
    pointer('pointerup', 0.70, 0.85);
    expect((await read()).guidePanels).toHaveLength(3);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await read()).guidePanels).toHaveLength(2);
  });

  it('2×2 四格上拖拽新格自动消除/收缩旧格并保持全局格间距，一步撤销完整恢复', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string;
      width: number;
      height: number;
      panels: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
    }>;
    const { pageId } = await read();
    await executeAgentCommand('apply_comic_template', { pageId, templateId: 'grid-2x2', mode: 'manual' }, false);
    const original = (await read()).panels;
    expect(original).toHaveLength(4);
    const boundsOf = (panel: { points: Array<{ x: number; y: number }> }) => {
      const xs = panel.points.map(p => p.x);
      const ys = panel.points.map(p => p.y);
      return {
        minX: Math.min(...xs), maxX: Math.max(...xs),
        minY: Math.min(...ys), maxY: Math.max(...ys),
        cx: (Math.min(...xs) + Math.max(...xs)) / 2,
        cy: (Math.min(...ys) + Math.max(...ys)) / 2,
      };
    };
    const withBounds = original.map(panel => ({ ...panel, b: boundsOf(panel) }));
    const bottomRow = withBounds.filter(panel => panel.b.cy > 0.5);
    const bottomLeft = bottomRow.reduce((a, b) => (a.b.cx < b.b.cx ? a : b));
    const bottomRight = bottomRow.reduce((a, b) => (a.b.cx > b.b.cx ? a : b));
    const newX0 = Number((bottomRight.b.minX - 0.07).toFixed(4));
    const newX1 = 0.94;
    const newY0 = Number((bottomRight.b.minY + 0.01).toFixed(4));
    const newY1 = 0.94;

    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    fireEvent.click(within(rail).getByRole('button', { name: '添加分镜格' }));
    const pointer = (type: string, nx: number, ny: number) => {
      fireEvent(stage, new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: nx * 1000,
        clientY: ny * 1000,
        altKey: true,
      }));
    };
    pointer('pointerdown', newX0, newY0);
    pointer('pointermove', newX1, newY1);
    pointer('pointerup', newX1, newY1);

    const after = await read();
    expect(after.panels).toHaveLength(4);
    const originalIds = new Set(original.map(panel => panel.id));
    const created = after.panels.find(panel => !originalIds.has(panel.id));
    expect(created).toBeTruthy();
    const createdBounds = boundsOf(created!);
    expect(createdBounds.minX).toBeCloseTo(newX0, 4);
    expect(createdBounds.maxX).toBeCloseTo(newX1, 4);
    expect(createdBounds.minY).toBeCloseTo(newY0, 4);
    expect(createdBounds.maxY).toBeCloseTo(newY1, 4);
    // 右下旧格被完全消除，左下旧格自动收缩并精确保持全局 gutterX = 14px
    expect(after.panels.some(panel => panel.id === bottomRight.id)).toBe(false);
    const shrunk = after.panels.find(panel => panel.id === bottomLeft.id);
    expect(shrunk).toBeTruthy();
    expect(shrunk!.points).toHaveLength(4);
    const shrunkBounds = boundsOf(shrunk!);
    expect(shrunkBounds.maxX).toBeCloseTo(createdBounds.minX - 14 / 832, 4);
    expect(Math.abs((createdBounds.minX - shrunkBounds.maxX) * 832 - 14)).toBeLessThan(0.2);
    // 顶排两格完全不受影响
    for (const panel of withBounds.filter(item => item.b.cy < 0.5)) {
      const afterPanel = after.panels.find(item => item.id === panel.id);
      expect(afterPanel).toBeTruthy();
      expect(afterPanel!.points).toEqual(panel.points);
    }

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    const restored = await read();
    expect(restored.panels).toHaveLength(4);
    const restoredById = new Map(restored.panels.map(panel => [panel.id, panel]));
    for (const panel of original) {
      expect(restoredById.get(panel.id)?.points).toEqual(panel.points);
    }
  });

  it('自动避让重叠画格设置默认开启，关闭后重叠新格不再收缩或删除旧格', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string;
      width: number;
      height: number;
      panels: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
    }>;
    const { pageId } = await read();
    await executeAgentCommand('apply_comic_template', { pageId, templateId: 'grid-2x2', mode: 'manual' }, false);
    const original = (await read()).panels;
    expect(original).toHaveLength(4);
    const boundsOf = (panel: { points: Array<{ x: number; y: number }> }) => {
      const xs = panel.points.map(p => p.x);
      const ys = panel.points.map(p => p.y);
      return {
        minX: Math.min(...xs), maxX: Math.max(...xs),
        minY: Math.min(...ys), maxY: Math.max(...ys),
        cx: (Math.min(...xs) + Math.max(...xs)) / 2,
        cy: (Math.min(...ys) + Math.max(...ys)) / 2,
      };
    };

    fireEvent.click(screen.getByRole('button', { name: '画布与版式设置' }));
    const layoutDialog = screen.getByRole('dialog', { name: '画布与版式设置' });
    const autoAvoidSwitch = within(layoutDialog).getByRole('switch', { name: '自动避让重叠画格' });
    expect(autoAvoidSwitch.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(autoAvoidSwitch);
    expect(autoAvoidSwitch.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: '画布与版式设置' }));

    const withBounds = original.map(panel => ({ ...panel, b: boundsOf(panel) }));
    const bottomRow = withBounds.filter(panel => panel.b.cy > 0.5);
    const bottomLeft = bottomRow.reduce((a, b) => (a.b.cx < b.b.cx ? a : b));
    const bottomRight = bottomRow.reduce((a, b) => (a.b.cx > b.b.cx ? a : b));
    const newX0 = Number((bottomRight.b.minX - 0.07).toFixed(4));
    const newX1 = 0.94;
    const newY0 = Number((bottomRight.b.minY + 0.01).toFixed(4));
    const newY1 = 0.94;

    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    fireEvent.click(within(rail).getByRole('button', { name: '添加分镜格' }));
    const pointer = (type: string, nx: number, ny: number) => {
      fireEvent(stage, new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: nx * 1000,
        clientY: ny * 1000,
        altKey: true,
      }));
    };
    pointer('pointerdown', newX0, newY0);
    pointer('pointermove', newX1, newY1);
    pointer('pointerup', newX1, newY1);

    const after = await read();
    expect(after.panels).toHaveLength(5);
    for (const panel of original) {
      const afterPanel = after.panels.find(item => item.id === panel.id);
      expect(afterPanel).toBeTruthy();
      expect(afterPanel!.points).toEqual(panel.points);
    }
    const created = after.panels.find(panel => !original.some(item => item.id === panel.id));
    expect(created).toBeTruthy();
    const createdBounds = boundsOf(created!);
    expect(createdBounds.minX).toBeCloseTo(newX0, 4);
    expect(createdBounds.maxX).toBeCloseTo(newX1, 4);
    expect(createdBounds.minY).toBeCloseTo(newY0, 4);
    expect(createdBounds.maxY).toBeCloseTo(newY1, 4);
    expect(bottomLeft.id).toBeTruthy();
  });

  it('拖拽已有画格松手自动避让重叠兄弟格，一步撤销完整恢复', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string;
      width: number;
      height: number;
      panels: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
    }>;
    const { pageId } = await read();
    await executeAgentCommand('apply_comic_template', { pageId, templateId: 'grid-2x2', mode: 'manual' }, false);
    const original = (await read()).panels;
    expect(original).toHaveLength(4);
    const boundsOf = (panel: { points: Array<{ x: number; y: number }> }) => {
      const xs = panel.points.map(p => p.x);
      const ys = panel.points.map(p => p.y);
      return {
        minX: Math.min(...xs), maxX: Math.max(...xs),
        minY: Math.min(...ys), maxY: Math.max(...ys),
        cx: (Math.min(...xs) + Math.max(...xs)) / 2,
        cy: (Math.min(...ys) + Math.max(...ys)) / 2,
      };
    };
    const withBounds = original.map(panel => ({ ...panel, b: boundsOf(panel) }));
    const active = withBounds[0];
    const vertexIndex = active.points.findIndex(pt => pt.x === active.b.maxX && pt.y === active.b.maxY);
    expect(vertexIndex).toBeGreaterThanOrEqual(0);
    const vertex = active.points[vertexIndex];
    const neighbor = withBounds.find(panel => (
      panel.id !== active.id
      && panel.b.minY > active.b.cy
      && panel.b.minX < active.b.maxX
      && panel.b.maxX > active.b.minX
    ));
    expect(neighbor).toBeTruthy();

    await executeAgentCommand('edit_comic_panel', { pageId, mode: 'manual', panelId: active.id }, false);
    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const handle = screen.getByRole('button', { name: `拖动第 ${vertexIndex + 1} 个角缩放画格` });
    const targetY = Number((neighbor!.b.minY + (neighbor!.b.maxY - neighbor!.b.minY) * 0.4).toFixed(4));
    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: vertex.x * 1000, clientY: vertex.y * 1000 }));
    fireEvent(stage, new MouseEvent('pointermove', {
      bubbles: true, button: 0, clientX: vertex.x * 1000, clientY: targetY * 1000, altKey: true,
    }));
    fireEvent(stage, new MouseEvent('pointerup', {
      bubbles: true, button: 0, clientX: vertex.x * 1000, clientY: targetY * 1000,
    }));

    const after = await read();
    const activeAfter = after.panels.find(panel => panel.id === active.id)!;
    expect(activeAfter).toBeTruthy();
    const activeBounds = boundsOf(activeAfter);
    expect(activeBounds.maxY).toBeGreaterThan(neighbor!.b.minY);
    const neighborAfter = after.panels.find(panel => panel.id === neighbor!.id);
    expect(neighborAfter).toBeTruthy();
    const neighborBounds = boundsOf(neighborAfter!);
    expect(neighborBounds.minY).toBeGreaterThan(neighbor!.b.minY);
    expect(Math.abs((neighborBounds.minY - activeBounds.maxY) * after.height - 14)).toBeLessThan(0.5);

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    const restored = await read();
    expect(restored.panels).toHaveLength(4);
    const restoredById = new Map(restored.panels.map(panel => [panel.id, panel]));
    for (const panel of original) {
      expect(restoredById.get(panel.id)?.points).toEqual(panel.points);
    }
  });

  it('L 形画格拖动外侧竖边对齐内凹竖边后合并为 4 顶点矩形', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const draft = createInitialComicDraft();
    draft.creationMode = 'manual';
    draft.panels = [{
      ...draft.panels[0],
      id: 'l-panel',
      name: '第 1 格',
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.9, y: 0.1 },
        { x: 0.9, y: 0.5 },
        { x: 0.5, y: 0.5 },
        { x: 0.5, y: 0.9 },
        { x: 0.1, y: 0.9 },
      ],
      rotation: 0,
    }];
    saveComicDraft(draft);
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string;
      width: number;
      height: number;
      panels: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
    }>;
    const before = await read();
    expect(before.panels).toHaveLength(1);
    expect(before.panels[0].points).toHaveLength(6);
    await executeAgentCommand('edit_comic_panel', { pageId: before.pageId, mode: 'manual', panelId: 'l-panel' }, false);
    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const edgeHandle = screen.getByRole('button', { name: '拖动第 2 条边调大小' });
    fireEvent(edgeHandle, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 900, clientY: 300 }));
    fireEvent(stage, new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 500, clientY: 300, altKey: true }));
    fireEvent(stage, new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 500, clientY: 300 }));

    const after = await read();
    expect(after.panels).toHaveLength(1);
    expect(after.panels[0].points).toHaveLength(4);
    const xs = after.panels[0].points.map(p => p.x);
    const ys = after.panels[0].points.map(p => p.y);
    expect(Math.min(...xs)).toBeCloseTo(0.1, 3);
    expect(Math.max(...xs)).toBeCloseTo(0.5, 3);
    expect(Math.min(...ys)).toBeCloseTo(0.1, 3);
    expect(Math.max(...ys)).toBeCloseTo(0.9, 3);
  });

  it('切格工具对角吸附画格角点并切成两块，不触发错误提示', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const { notify } = renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string;
      width: number;
      height: number;
      panels: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
    }>;
    const { pageId } = await read();
    await executeAgentCommand('apply_comic_template', { pageId, templateId: 'single-splash', mode: 'manual' }, false);
    const before = (await read()).panels;
    expect(before).toHaveLength(1);
    const xs = before[0].points.map(p => p.x);
    const ys = before[0].points.map(p => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    fireEvent.click(screen.getByRole('button', { name: '切分画格' }));
    const pointer = (type: string, nx: number, ny: number) => {
      fireEvent(stage, new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: nx * 1000,
        clientY: ny * 1000,
      }));
    };
    pointer('pointerdown', minX + 0.005, minY + 0.005);
    pointer('pointermove', maxX - 0.005, maxY - 0.005);
    pointer('pointerup', maxX - 0.005, maxY - 0.005);

    const after = await read();
    expect(after.panels).toHaveLength(2);
    expect(notify.mock.calls.some(call => call[1] === 'error')).toBe(false);
  });

  it('切格严格贯穿预览与执行一致：短线不切不报错，一条长线跨 3 格连续切并 1 步撤销恢复', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const base = createInitialComicDraft();
    const panelBase = base.panels[0];
    const makePanel = (id: string, x: number, y: number, w: number, h: number, z: number) => ({
      ...panelBase,
      id,
      name: id,
      points: rectToPolygon(x, y, w, h),
      rotation: 0,
      zIndex: z,
      anchors: [],
      image: undefined,
      locked: false,
      inset: false,
      bleed: false,
      prompt: '',
      negativePrompt: '',
    });
    const original = [
      makePanel('g1', 0.05, 0.15, 0.25, 0.50, 1),
      makePanel('g2', 0.35, 0.15, 0.25, 0.50, 2),
      makePanel('g3', 0.65, 0.15, 0.30, 0.50, 3),
      makePanel('far', 0.35, 0.72, 0.25, 0.22, 4),
    ];
    saveComicDraft({ ...base, creationMode: 'manual', readingDirection: 'ltr', panels: original });
    const { notify } = renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string;
      width: number;
      height: number;
      panels: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
    }>;
    const before = await read();
    expect(before.panels).toHaveLength(4);

    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const pointer = (type: string, nx: number, ny: number) => {
      fireEvent(stage, new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: nx * 1000,
        clientY: ny * 1000,
      }));
    };
    const highlightedPanels = () => (
      Array.from(stage.querySelectorAll('polygon')).filter(el => el.getAttribute('stroke') === '#ef4444').length
    );
    const previewBands = () => (
      Array.from(stage.querySelectorAll('line')).filter(el => (
        el.getAttribute('stroke') === '#ef4444'
        && el.getAttribute('stroke-width') === '14'
      )).length
    );

    fireEvent.click(screen.getByRole('button', { name: '切分画格' }));

    // 格内短线拖动中：不得预览任何画格高亮或格缝带宽
    pointer('pointerdown', 0.40, 0.30);
    pointer('pointermove', 0.42, 0.34);
    expect(highlightedPanels()).toBe(0);
    expect(previewBands()).toBe(0);
    pointer('pointerup', 0.42, 0.34);
    expect((await read()).panels).toHaveLength(4);
    expect(notify.mock.calls.some(call => call[1] === 'error')).toBe(false);

    // 一条完整长线横穿前 3 格：预览恰好命中 3 格（每格一条 14px 半透明切缝带）
    pointer('pointerdown', 0.05, 0.40);
    pointer('pointermove', 0.95, 0.40);
    expect(highlightedPanels()).toBe(3);
    expect(previewBands()).toBe(3);
    pointer('pointerup', 0.95, 0.40);

    const after = await read();
    expect(after.panels).toHaveLength(7);
    const originalIds = new Set(original.map(panel => panel.id));
    const keptOriginalIds = new Set(after.panels.filter(panel => originalIds.has(panel.id)).map(panel => panel.id));
    expect(keptOriginalIds).toEqual(originalIds);
    for (const untouched of [original[0], original[1], original[2]]) {
      const beforePanel = before.panels.find(panel => panel.id === untouched.id)!;
      const afterPanel = after.panels.find(panel => panel.id === untouched.id)!;
      expect(afterPanel.points).not.toEqual(beforePanel.points);
    }
    const farAfter = after.panels.find(panel => panel.id === 'far')!;
    expect(farAfter.points).toEqual(before.panels.find(panel => panel.id === 'far')!.points);

    // 一次撤销完整恢复全部 3 个被切画格
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    const restored = await read();
    expect(restored.panels).toHaveLength(4);
    const restoredById = new Map(restored.panels.map(panel => [panel.id, panel]));
    for (const panel of before.panels) {
      expect(restoredById.get(panel.id)?.points).toEqual(panel.points);
    }
  });

  it('AI 整页模式支持跨多引导格连续切与 1 步撤销，短线不切且不报错', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const base = createInitialComicDraft();
    const makeGuide = (id: string, x: number, y: number, w: number, h: number) => ({
      id,
      label: id,
      summary: '',
      x,
      y,
      width: w,
      height: h,
      points: rectToPolygon(x, y, w, h),
    });
    const guides = [
      makeGuide('ga', 0.05, 0.15, 0.25, 0.50),
      makeGuide('gb', 0.35, 0.15, 0.25, 0.50),
      makeGuide('gc', 0.65, 0.15, 0.30, 0.50),
      makeGuide('far', 0.35, 0.72, 0.25, 0.22),
    ];
    saveComicDraft({
      ...base,
      creationMode: 'ai-page',
      readingDirection: 'ltr',
      aiPage: { ...base.aiPage, guidePanels: guides },
    });
    const { notify } = renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      guidePanels: Array<{ id: string; points?: Array<{ x: number; y: number }> }>;
    }>;
    const before = await read();
    expect(before.guidePanels).toHaveLength(4);

    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const pointer = (type: string, nx: number, ny: number) => {
      fireEvent(stage, new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: nx * 1000,
        clientY: ny * 1000,
      }));
    };
    const previewBands = () => (
      Array.from(stage.querySelectorAll('line')).filter(el => (
        el.getAttribute('stroke') === '#ef4444'
        && el.getAttribute('stroke-width') === '14'
      )).length
    );

    fireEvent.click(screen.getByRole('button', { name: '切分画格' }));

    // 右侧引导格内短斜线：不触发任何切分
    pointer('pointerdown', 0.72, 0.30);
    pointer('pointermove', 0.74, 0.34);
    expect(previewBands()).toBe(0);
    pointer('pointerup', 0.74, 0.34);
    expect((await read()).guidePanels).toHaveLength(4);
    expect(notify.mock.calls.some(call => call[1] === 'error')).toBe(false);

    // 完整长线横穿前 3 个引导格
    pointer('pointerdown', 0.05, 0.40);
    pointer('pointermove', 0.95, 0.40);
    expect(previewBands()).toBe(3);
    pointer('pointerup', 0.95, 0.40);
    const after = await read();
    expect(after.guidePanels).toHaveLength(7);
    const farAfter = after.guidePanels.find(gp => gp.id === 'far')!;
    expect(farAfter.points).toEqual(before.guidePanels.find(gp => gp.id === 'far')!.points);

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    const restored = await read();
    expect(restored.guidePanels).toHaveLength(4);
    const restoredById = new Map(restored.guidePanels.map(gp => [gp.id, gp]));
    for (const gp of before.guidePanels) {
      expect(restoredById.get(gp.id)?.points).toEqual(gp.points);
    }
  });

  it('AI 整页出血格被新格避让裁切后不再被出血外扩重新吃掉让出的格缝', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const base = createInitialComicDraft();
    saveComicDraft({
      ...base,
      creationMode: 'ai-page',
      readingDirection: 'ltr',
      aiPage: {
        ...base.aiPage,
        guidePanels: [{
          id: 'bleedFull',
          label: '出血格',
          summary: '',
          x: 0,
          y: 0,
          width: 1,
          height: 1,
          points: rectToPolygon(0, 0, 1, 1),
          bleed: true,
        }],
      },
    });
    renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      guidePanels: Array<{
        id: string;
        bleed?: boolean;
        bleedCarved?: boolean;
        points?: Array<{ x: number; y: number }>;
      }>;
    }>;

    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    fireEvent.click(within(rail).getByRole('button', { name: '添加分镜格' }));
    const pointer = (type: string, nx: number, ny: number) => {
      fireEvent(stage, new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: nx * 1000,
        clientY: ny * 1000,
        altKey: true,
      }));
    };
    // 新格覆盖绝大部分页面，只给出血旧格左侧留下约 44px 宽的整退残条（maxX≈0.053，落在旧出血外扩阈值 0.065 内）
    pointer('pointerdown', 0.07, 0.04);
    pointer('pointermove', 0.99, 0.96);
    pointer('pointerup', 0.99, 0.96);

    const after = await read();
    const carved = after.guidePanels.find(gp => gp.id === 'bleedFull');
    expect(carved).toBeTruthy();
    expect(carved!.bleed).toBe(true);
    expect(carved!.bleedCarved).toBe(true);
    const carvedPts = carved!.points || [];
    const carvedMaxX = Math.max(...carvedPts.map(pt => pt.x));
    expect(carvedMaxX).toBeGreaterThan(0.04);
    expect(carvedMaxX).toBeLessThan(0.065);
    // 渲染取多边形时不再被出血外扩压成零宽（保持让出的格缝）
    const renderedPoly = getGuidePanelPolygon({
      id: carved!.id,
      label: carved!.id,
      summary: '',
      x: 0,
      y: 0,
      width: carvedMaxX,
      height: 1,
      points: carvedPts,
      bleed: true,
      bleedCarved: carved!.bleedCarved,
    });
    expect(Math.max(...renderedPoly.map(pt => pt.x))).toBeCloseTo(carvedMaxX, 4);
    expect(Math.max(...renderedPoly.map(pt => pt.x))).toBeGreaterThan(0.04);
  });

  it('AI 分镜重排改写引导格 points 时清除旧的 bleedCarved 标记', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const base = createInitialComicDraft();
    const oldPoints = [
      { x: 0.04, y: 0.04 },
      { x: 0.62, y: 0.04 },
      { x: 0.62, y: 0.96 },
      { x: 0.04, y: 0.96 },
    ];
    const newPoints = [
      { x: 0.04, y: 0.04 },
      { x: 0.72, y: 0.04 },
      { x: 0.72, y: 0.96 },
      { x: 0.04, y: 0.96 },
    ];
    saveComicDraft({
      ...base,
      creationMode: 'ai-page',
      aiPage: {
        ...base.aiPage,
        guidePanels: [{
          id: 'g-bleed',
          label: '出血引导格',
          summary: '',
          x: 0.04,
          y: 0.04,
          width: 0.58,
          height: 0.92,
          points: oldPoints,
          bleed: true,
          bleedCarved: true,
        }],
      },
    });
    vi.spyOn(promptAgentService, 'planComicStoryboard').mockResolvedValue({
      layoutHint: 'two panels',
      anchors: [],
      guidePanels: [{
        label: '出血引导格',
        summary: '重排后的格',
        x: 0.04,
        y: 0.04,
        width: 0.68,
        height: 0.92,
        points: newPoints,
        bleed: true,
      }],
    });
    renderStudio();
    await executeAgentCommand('plan_comic_storyboard', {
      storyPrompt: '重排引导格',
      preserveLayout: true,
    }, false);
    const after = await executeAgentCommand('read_comic_page', {}, true) as {
      guidePanels: Array<{ id: string; points?: Array<{ x: number; y: number }>; bleed?: boolean; bleedCarved?: boolean }>;
    };
    const guide = after.guidePanels[0];
    expect(guide.points).toEqual(newPoints);
    expect(guide.bleed).toBe(true);
    expect(guide.bleedCarved).toBeUndefined();
  });

  it('StrictMode 下撤销 / 重做在事件处理器内单次推进，不污染 undo/redo 栈', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio({ strict: true });
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      pageId: string;
      texts: Array<{ text: string }>;
    }>;
    const { pageId } = await read();
    await executeAgentCommand('apply_comic_layout', {
      pageId,
      items: [{ kind: 'text', x: 0.25, y: 0.3, text: '测试台词' }],
    }, false);
    expect((await read()).texts).toEqual([expect.objectContaining({ text: '测试台词' })]);

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await read()).texts).toHaveLength(0);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '重做' }));
    expect((await read()).texts).toEqual([expect.objectContaining({ text: '测试台词' })]);
    // 再撤销一次仍能干净回到初始空状态
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await read()).texts).toHaveLength(0);
  });

  it('切格达到 COMIC_PANEL_SOFT_MAX 上限时按原始画格总数预检，只切到上限并提示', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const base = createInitialComicDraft();
    const panelBase = base.panels[0];
    const makePanel = (id: string, x: number, y: number, w: number, h: number, z: number) => ({
      ...panelBase,
      id,
      name: id,
      points: rectToPolygon(x, y, w, h),
      rotation: 0,
      zIndex: z,
      anchors: [],
      image: undefined,
      locked: false,
      inset: false,
      bleed: false,
      prompt: '',
      negativePrompt: '',
    });
    const panels = [
      makePanel('t1', 0.05, 0.10, 0.25, 0.40, 1),
      makePanel('t2', 0.35, 0.10, 0.25, 0.40, 2),
      makePanel('t3', 0.65, 0.10, 0.30, 0.40, 3),
    ];
    let idx = 4;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 10; col++) {
        panels.push(makePanel(
          `extra-${row}-${col}`,
          0.04 + col * 0.095,
          0.55 + row * 0.20,
          0.08,
          0.17,
          idx++,
        ));
      }
    }
    expect(panels).toHaveLength(23);
    saveComicDraft({ ...base, creationMode: 'manual', readingDirection: 'ltr', panels });
    const { notify } = renderStudio();
    const read = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      panels: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
    }>;
    const before = await read();
    expect(before.panels).toHaveLength(23);

    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    fireEvent.click(screen.getByRole('button', { name: '切分画格' }));
    const pointer = (type: string, nx: number, ny: number) => {
      fireEvent(stage, new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: nx * 1000,
        clientY: ny * 1000,
      }));
    };
    pointer('pointerdown', 0.05, 0.30);
    pointer('pointermove', 0.95, 0.30);
    pointer('pointerup', 0.95, 0.30);

    const after = await read();
    expect(after.panels).toHaveLength(24);
    // 只接受第一个可切格（t1），其余格连同后续命中格原样保留
    for (const id of ['t2', 't3']) {
      expect(after.panels.find(panel => panel.id === id)?.points).toEqual(
        before.panels.find(panel => panel.id === id)!.points,
      );
    }
    expect(after.panels.find(panel => panel.id === 't1')?.points).not.toEqual(
      before.panels.find(panel => panel.id === 't1')!.points,
    );
    expect(notify.mock.calls.some(call => call[1] === 'error' && String(call[0]).includes('上限'))).toBe(true);
  });

  it('slims the template popover to flat ordered cards with a template manager entry', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    fireEvent.click(screen.getByRole('button', { name: '分镜模板' }));
    const popover = screen.getByRole('dialog', { name: '分镜模板' });

    expect(within(popover).queryByRole('button', { name: /常用叙事|主次焦点|多格叙事/ })).toBeNull();
    expect(within(popover).queryByRole('button', { name: '大图浏览' })).toBeNull();
    expect(within(popover).getByRole('button', { name: '模板管理' })).toBeTruthy();

    const cards = within(popover).getAllByRole('button', { name: /^套用模板 / });
    expect(cards).toHaveLength(12);
    expect(cards[0].getAttribute('aria-label')).toBe('套用模板 经典 4 格（1-2-1）');
    expect(within(popover).getByText('经典 4 格（1-2-1）')).toBeTruthy();
    expect(within(popover).getByText('右侧主镜头')).toBeTruthy();
    expect(within(popover).getByText('832×1216')).toBeTruthy();

    fireEvent.click(within(popover).getByRole('button', { name: '模板管理' }));
    expect(screen.queryByRole('dialog', { name: '分镜模板' })).toBeNull();
    const manager = screen.getByRole('dialog', { name: '分镜模板管理' });
    expect(within(manager).getByText('自定义 0 · 内置 12')).toBeTruthy();
    expect(within(manager).getByPlaceholderText('搜索模板…')).toBeTruthy();
    expect(within(manager).getByRole('button', { name: '全部' })).toBeTruthy();
    expect(within(manager).getByRole('button', { name: '自定义 (0)' })).toBeTruthy();
    expect(within(manager).getByRole('button', { name: '内置 (12)' })).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '分镜模板管理' })).toBeNull();
  });

  it('manages templates end to end: search, save, rename, overwrite, duplicate, pin/hide, delete, import/export', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const downloadSpy = vi.spyOn(fileDownload, 'downloadFile').mockResolvedValue({ saved: true, cancelled: false });
    const { notify } = renderStudio();

    fireEvent.click(screen.getByRole('button', { name: '分镜模板' }));
    fireEvent.click(screen.getByRole('button', { name: '模板管理' }));
    const manager = () => screen.getByRole('dialog', { name: '分镜模板管理' });

    // 搜索过滤
    fireEvent.change(within(manager()).getByPlaceholderText('搜索模板…'), { target: { value: '经典' } });
    expect(within(manager()).getAllByRole('button', { name: /^套用模板 / })).toHaveLength(1);
    expect(within(manager()).getByRole('button', { name: '套用模板 经典 4 格（1-2-1）' })).toBeTruthy();
    fireEvent.change(within(manager()).getByPlaceholderText('搜索模板…'), { target: { value: '' } });

    // 保存当前页为自定义模板
    fireEvent.change(within(manager()).getByPlaceholderText('输入名称，将当前页面存为模板…'), { target: { value: '我的四格' } });
    fireEvent.click(within(manager()).getByRole('button', { name: '存为新模板' }));
    expect(within(manager()).getByText('我的四格')).toBeTruthy();
    expect(within(manager()).getByText('自定义 1 · 内置 12')).toBeTruthy();
    expect(loadCustomComicTemplates()).toHaveLength(1);
    expect(loadCustomComicTemplates()[0].panels).toHaveLength(4);

    // 行内重命名（Esc 取消、Enter 保存）
    fireEvent.click(within(manager()).getByRole('button', { name: '重命名 我的四格' }));
    const renameInput = within(manager()).getByRole('textbox', { name: '模板名称' });
    fireEvent.change(renameInput, { target: { value: '暂存名' } });
    fireEvent.keyDown(renameInput, { key: 'Escape' });
    expect(within(manager()).queryByRole('textbox', { name: '模板名称' })).toBeNull();
    expect(within(manager()).getByText('我的四格')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '分镜模板管理' })).toBeTruthy();
    fireEvent.click(within(manager()).getByRole('button', { name: '重命名 我的四格' }));
    const renameInputAgain = within(manager()).getByRole('textbox', { name: '模板名称' });
    fireEvent.change(renameInputAgain, { target: { value: '改名四格' } });
    fireEvent.keyDown(renameInputAgain, { key: 'Enter' });
    expect(within(manager()).getByText('改名四格')).toBeTruthy();
    expect(within(manager()).queryByText('我的四格')).toBeNull();
    expect(loadCustomComicTemplates()[0].label).toBe('改名四格');

    // 用当前页覆盖自定义模板布局
    await executeAgentCommand('apply_comic_template', { templateId: 'two-horizontal', mode: 'manual' }, false);
    fireEvent.click(within(manager()).getByRole('button', { name: '用当前页覆盖 改名四格' }));
    await waitFor(() => {
      expect(notify).toHaveBeenCalledWith('已更新模板布局');
    });
    expect(loadCustomComicTemplates()[0].panels).toHaveLength(2);
    const overwrittenCard = within(manager()).getByText('改名四格').closest('article')!;
    expect(within(overwrittenCard).getByText('2 格')).toBeTruthy();

    // 复制内置模板为自定义副本
    fireEvent.click(within(manager()).getByRole('button', { name: '复制为自定义 经典 4 格（1-2-1）' }));
    expect(notify).toHaveBeenCalledWith('已复制为自定义模板');
    expect(within(manager()).getByText('经典 4 格（1-2-1） 副本')).toBeTruthy();
    expect(loadCustomComicTemplates()).toHaveLength(2);
    expect(loadCustomComicTemplates()[0].panels).toHaveLength(4);

    // 置顶并隐藏内置模板
    fireEvent.click(within(manager()).getByRole('button', { name: '置顶 右侧主镜头' }));
    expect(loadComicTemplateLibraryPrefs().pinnedIds).toContain('hero-right');
    fireEvent.click(within(manager()).getByRole('button', { name: '隐藏 均衡 2×2 四格' }));
    expect(loadComicTemplateLibraryPrefs().hiddenIds).toContain('grid-2x2');
    const hiddenCard = within(manager()).getByText('均衡 2×2 四格').closest('article')!;
    expect(within(hiddenCard).getByText('已隐藏')).toBeTruthy();
    expect(within(manager()).getByRole('button', { name: '全部显示' })).toBeTruthy();

    fireEvent.click(within(manager()).getByRole('button', { name: '关闭' }));
    fireEvent.click(screen.getByRole('button', { name: '分镜模板' }));
    const popover = screen.getByRole('dialog', { name: '分镜模板' });
    expect(within(popover).queryByText('均衡 2×2 四格')).toBeNull();
    expect(within(popover).getByText('右侧主镜头')).toBeTruthy();
    const railCards = within(popover).getAllByRole('button', { name: /^套用模板 / });
    expect(railCards[0].getAttribute('aria-label')).toBe('套用模板 右侧主镜头');
    expect(within(popover).getAllByText('自定义')).toHaveLength(2);

    // 已隐藏 N 个打开管理弹窗，全部显示恢复隐藏模板
    fireEvent.click(within(popover).getByRole('button', { name: '已隐藏 1 个' }));
    expect(screen.getByRole('dialog', { name: '分镜模板管理' })).toBeTruthy();
    fireEvent.click(within(manager()).getByRole('button', { name: '全部显示' }));
    expect(within(manager()).queryByRole('button', { name: '全部显示' })).toBeNull();
    expect(loadComicTemplateLibraryPrefs().hiddenIds).toEqual([]);
    fireEvent.click(within(manager()).getByRole('button', { name: '关闭' }));
    fireEvent.click(screen.getByRole('button', { name: '分镜模板' }));
    expect(within(screen.getByRole('dialog', { name: '分镜模板' })).getByText('均衡 2×2 四格')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog', { name: '分镜模板' })).getByRole('button', { name: '模板管理' }));

    // 删除自定义模板
    fireEvent.click(within(manager()).getByRole('button', { name: '删除自定义模板 改名四格' }));
    expect(within(manager()).queryByText('改名四格')).toBeNull();
    expect(loadCustomComicTemplates().some(tpl => tpl.label === '改名四格')).toBe(false);

    // 导出 JSON 并触发浏览器下载
    fireEvent.click(within(manager()).getByRole('button', { name: '导出' }));
    await waitFor(() => expect(downloadSpy).toHaveBeenCalledTimes(1));
    const [blobArg, filenameArg] = downloadSpy.mock.calls[0] as [Blob, string];
    expect(filenameArg).toMatch(/^comic-templates-\d{8}\.json$/);
    expect(notify).toHaveBeenCalledWith(`已导出模板 ${filenameArg}`);
    const readBlob = Promise.withResolvers<string>();
    const reader = new FileReader();
    reader.onload = () => readBlob.resolve(String(reader.result));
    reader.onerror = () => readBlob.reject(reader.error);
    reader.readAsText(blobArg);
    const exportedText = await readBlob.promise;
    const exported = JSON.parse(exportedText) as {
      version: number;
      customTemplates: Array<{ label: string }>;
    };
    expect(exported.version).toBe(1);
    expect(exported.customTemplates.some(tpl => tpl.label === '经典 4 格（1-2-1） 副本')).toBe(true);

    // 导入 JSON 更新状态并提示
    const importBundle = {
      version: 1,
      exportedAt: Date.now(),
      customTemplates: [{
        id: 'imported-template-1',
        label: '导入四格',
        createdAt: Date.now(),
        panels: [{
          name: '第 1 格',
          points: rectToPolygon(0.04, 0.04, 0.92, 0.44),
          rotation: 0,
          zIndex: 1,
          borderWidth: 3,
          borderless: true,
          fillColor: '#dbeafe',
          speedlines: true,
        }],
      }],
      prefs: { pinnedIds: ['imported-template-1'], hiddenIds: [], updatedAt: Date.now() },
    };
    const importFile = new File([JSON.stringify(importBundle)], 'templates.json', { type: 'application/json' });
    Object.defineProperty(importFile, 'text', { value: async () => JSON.stringify(importBundle) });
    const fileInput = manager().querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [importFile] } });
    await waitFor(() => {
      expect(notify).toHaveBeenCalledWith('已导入 1 个模板');
    });
    expect(within(manager()).getByText('导入四格')).toBeTruthy();
    expect(loadCustomComicTemplates().some(tpl => tpl.label === '导入四格')).toBe(true);
    expect(within(manager()).getByRole('button', { name: '取消置顶 导入四格' })).toBeTruthy();

    fireEvent.click(within(manager()).getByRole('button', { name: '关闭' }));
  });

  it('顶栏保存按钮与 Ctrl/Cmd+S 立即保存当前页并反馈已保存状态', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const saveSpy = vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({
      ok: true,
      book: { ...book, revision: 1 },
      syncedToServer: true,
    }));
    renderStudio();
    const banner = screen.getByRole('banner');
    const saveButton = within(banner).getByRole('button', { name: '保存当前页' });
    expect(saveButton.getAttribute('aria-keyshortcuts')).toBe('Control+S Meta+S');
    expect(saveSpy).not.toHaveBeenCalled();

    fireEvent.click(saveButton);
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(within(banner).getByRole('button', { name: '已保存' })).toBeTruthy();
    });

    const shortcut = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true, bubbles: true });
    window.dispatchEvent(shortcut);
    expect(shortcut.defaultPrevented).toBe(true);
    await waitFor(() => expect(saveSpy.mock.calls.length).toBeGreaterThanOrEqual(2));

    const textarea = document.querySelector('textarea');
    expect(textarea).toBeTruthy();
    const editableShortcut = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true, bubbles: true });
    textarea!.dispatchEvent(editableShortcut);
    expect(editableShortcut.defaultPrevented).toBe(true);
    await waitFor(() => expect(saveSpy.mock.calls.length).toBeGreaterThanOrEqual(3));
  });

});

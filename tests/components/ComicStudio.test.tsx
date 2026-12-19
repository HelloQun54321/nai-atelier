// @vitest-environment jsdom
/**
 * [INPUT]: 挂载漫画工作台，通过助手页面桥与界面发送操作。
 * [OUTPUT]: 验证分镜、嵌字、气泡样式、底图预览、智能排版、撤销与切页。
 * [POS]: 检查工作台与助手共享的草稿状态。
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';
import { ComicStudio } from '../../components/comic/ComicStudio';
import { comicBookshelfService } from '../../services/comic/comicBookshelfService';
import { createGuidePanelsFromTemplate, createInitialComicDraft } from '../../services/comic/comicGeometry';
import { saveComicDraft } from '../../services/comic/comicStorage';
import * as comicExporter from '../../services/comic/comicExporter';
import * as generationSeries from '../../services/generationSeries';
import * as naiKeyPool from '../../services/naiKeyPool';
import * as naiService from '../../services/naiService';
import { operateAgentPage, readAgentPage } from '../../services/agentWorkspace';
import { promptAgentService } from '../../services/promptAgent';
import { executeAgentCommand, getAgentCommands } from '../../services/agentCommands';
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

  const renderStudio = () => {
    const notify = vi.fn();
    render(
      <ConfirmDialogProvider>
        <ComicStudio chains={mockChains} notify={notify} />
      </ConfirmDialogProvider>,
    );
    return { notify };
  };

  it('switches P02 to P01 with the page strip closed and preserves edits during a rapid round trip', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({ book, syncedToServer: true }));
    renderStudio();
    const read = () => executeAgentCommand(document.body, 'read_comic_page', {}, true) as Promise<{
      bookId: string; pageId: string; pageNumber: number; texts: { text: string }[];
    }>;
    const go = (args: Record<string, unknown>) => operateAgentPage({
      action: 'command', command: 'switch_comic_page', snapshotId: readAgentPage().snapshotId, permissionMode: 'read_only', args,
    });
    const letter = (pageId: string, text: string) => executeAgentCommand(document.body, 'apply_comic_layout', {
      pageId, items: [{ kind: 'text', x: 0.5, y: 0.5, text }],
    }, false);
    const first = await read();
    fireEvent.click(within(screen.getByLabelText('作品组漫画列表')).getByRole('button', { name: /新建一页/ }));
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
    const read = () => executeAgentCommand(document.body, 'read_comic_page', { templates: true }, true) as Promise<{
      pageId: string; creationMode: string; templates: { id: string }[]; panels: { id: string }[];
    }>;
    const { pageId, templates } = await read();
    expect(templates).toContainEqual(expect.objectContaining({ id: 'two-horizontal' }));
    const apply = (args: Record<string, unknown>) => executeAgentCommand(document.body, 'apply_comic_template', { pageId, ...args }, false);
    const edit = (args: Record<string, unknown>, readOnly = false) => executeAgentCommand(document.body, 'edit_comic_panel', { pageId, ...args }, readOnly);
    await apply({ templateId: 'two-horizontal', mode: 'manual' });
    const { panels } = await read();
    expect(panels).toHaveLength(2);
    for (const [index, agentSessionId, prompt] of [[0, 'first', 'rain'], [1, 'second', 'sun']] as const) {
      const page = readAgentPage();
      expect(page.commands?.some(cmd => cmd.name === 'edit_comic_panel')).toBe(true);
      const receipt = await operateAgentPage({
        action: 'command', command: 'edit_comic_panel', agentSessionId, snapshotId: page.snapshotId,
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
    expect((screen.getByPlaceholderText('中文镜头剧情摘要') as HTMLInputElement).value).toBe('第二格');
    expect((screen.getByPlaceholderText(/英文机位/) as HTMLInputElement).value).toBe('wide shot');
    await expect(edit({ mode: 'manual', panelId: 'stale' })).rejects.toThrow('画格');
    await expect(apply({ mode: 'manual', templateId: 'two-horizontal' })).rejects.toThrow('模式');
    await expect(edit({ pageId: 'old-page', mode: 'manual' })).rejects.toThrow('切换');
    expect((await read()).creationMode).toBe('ai-page');
  });

  it('助手只读观察无字底图，按人脸框排版，整批撤销不丢台词', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const read = () => executeAgentCommand(document.body, 'read_comic_page', {}, true) as Promise<{
      pageId: string; bubbles: { id: string; text: string; x: number; y: number }[];
    }>;
    const { pageId } = await read();
    await executeAgentCommand(document.body, 'apply_comic_layout', { pageId, items: [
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
      const preview = await executeAgentCommand(document.body, 'inspect_comic_canvas', { hideLettering: true }, true);
      expect(preview).toMatchObject({ canvas: { pageId, hideLettering: true } });
      expect(render.mock.calls[0][0]).toMatchObject({ bubbles: [], texts: [] });
      expect(close).toHaveBeenCalledOnce();
      expect((await read()).bubbles).toEqual(bubbles);
    } finally { vi.unstubAllGlobals(); }
    const args = { pageId, ids: bubbles.map(b => b.id), avoid: [{ x: 0.4, y: 0.02, width: 0.2, height: 0.24 }] };
    const command = 'layout_comic_bubbles';
    await expect(executeAgentCommand(document.body, command, args, true)).rejects.toThrow('只读');
    const page = readAgentPage();
    expect(page.commands?.some(cmd => cmd.name === command)).toBe(true);
    const receipt = await operateAgentPage({ action: 'command', command, snapshotId: page.snapshotId, args });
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
    const read = () => executeAgentCommand(document.body, 'read_comic_page', {}, true) as Promise<{
      pageId: string; bubbles: { id: string; text: string }[];
    }>;
    const { pageId } = await read();
    await executeAgentCommand(document.body, 'apply_comic_layout', {
      pageId, items: ['甲', '乙', '丙'].map((text, i) => ({ kind: 'bubble', text, x: 0.2 + i * 0.3, y: 0.3 })),
    }, false);
    const { bubbles } = await read();
    const ids = [bubbles[0].id, bubbles[2].id];
    const style = { shape: 'shout', fillColor: '#FFF0CC', strokeColor: '#662211', strokeWidth: 5, textColor: '#aa2200', width: 0.32, height: 0.22, fontSize: 32 };
    const command = 'style_comic_bubbles';
    const args = { pageId, ids, style };
    await expect(executeAgentCommand(document.body, command, args, true)).rejects.toThrow('只读');
    await expect(executeAgentCommand(document.body, command, { ...args, pageId: 'old' }, false)).rejects.toThrow('切换');
    const page = readAgentPage();
    expect(page.commands?.find(item => item.name === command)?.parameters.style).toMatchObject({ shape: expect.stringContaining('shout') });
    const receipt = await operateAgentPage({ action: 'command', command, snapshotId: page.snapshotId, args });
    expect(receipt.result).toEqual({ pageId, ids });
    expect((await read()).bubbles).toEqual([{ ...bubbles[0], ...style }, bubbles[1], { ...bubbles[2], ...style }]);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await read()).bubbles).toEqual(bubbles);
  });

  it('lets the assistant position lettering, undo the batch and reject a stale page', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    const command = (name: string, args = {}, readOnly = false) =>
      executeAgentCommand(document.body, name, args, readOnly);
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
    fireEvent.click(within(screen.getByLabelText('作品组漫画列表')).getByRole('button', { name: /新建一页/ }));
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
    const start = () => executeAgentCommand(document.body, 'generate_and_letter_comic', args, false);
    const read = () => executeAgentCommand(document.body, 'read_comic_page', {}, true);
    await start();
    await waitFor(async () => expect(await read()).toMatchObject({ hasGeneratedImage: true, generation: { state: 'succeeded' }, bubbles: [{ text: '你好', x: 0.2, y: 0.3 }] }));
    await start();
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('starts at Step 1 style tab for blank pages, steps into panel generation with anchors, and supports left page strip & Delete/Undo', async () => {
    renderStudio();
    // 空白新页先停在步骤 1「画风设定」，按「1 画风 → 2 分镜 → 3 嵌字」三步推进（无独立图层主标签）
    expect(screen.getByRole('tab', { name: /画风设定/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('tab', { name: /图层/ })).toBeNull();
    // 左侧作品组漫画页竖向滚动条默认可见，且支持直接新增一页
    const pageStrip = screen.getByLabelText('作品组漫画列表');
    expect(within(pageStrip).getByText('P01')).toBeTruthy();
    fireEvent.click(within(pageStrip).getByRole('button', { name: /新建一页/ }));
    expect(within(pageStrip).getByText('P02')).toBeTruthy();

    // Tab 1「全页公共负面词（选填）」默认折叠；通过底部下一步按钮推进到「分镜生图」
    const negSummary = screen.getByText('全页公共负面词（选填）');
    expect((negSummary.closest('details') as HTMLDetailsElement).open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /下一步：分镜生图/ }));
    expect(screen.getByRole('tab', { name: /分镜生图/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: /手动逐格/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /生成当前格/ })).toBeTruthy();
    const panelPrompt = screen.getByRole('combobox', { name: '本格画面描述' });
    expect(screen.getAllByLabelText('提示词中文翻译').length).toBeGreaterThanOrEqual(1);
    fireEvent.change(panelPrompt, { target: { value: 'rain' } });
    await waitFor(() => expect(screen.getAllByLabelText('提示词中文翻译').some(zone => within(zone).queryByText('rain'))).toBe(true));
    expect(screen.getByTitle('复制本格画面描述')).toBeTruthy();

    // 通过「+ 角色」统一选择面板从角色库加入角色锚点并追加「+ 场景/道具」点，且画布锚点落在第 1 格高度内
    fireEvent.click(screen.getByRole('button', { name: '添加角色锚点' }));
    fireEvent.click(screen.getByRole('button', { name: /银发女主/ }));
    expect(screen.getByText('1/12')).toBeTruthy();
    expect(screen.getByRole('button', { name: '定位锚点 银发女主' })).toBeTruthy();
    const canvasPin = screen.getByRole('button', { name: '画布锚点 银发女主' });
    const pinTopPercent = parseFloat(canvasPin.style.top);
    expect(pinTopPercent).toBeGreaterThan(5);
    expect(pinTopPercent).toBeLessThan(30);

    fireEvent.click(screen.getByRole('button', { name: '添加场景或道具锚点' }));
    expect(screen.getByText('2/12')).toBeTruthy();

    // 点击格号条切换到第 2 格，Delete 键删除，撤销恢复
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect((screen.getByRole('textbox', { name: '分镜格名称' }) as HTMLInputElement).value).toBe('第 2 格');
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(screen.queryByRole('button', { name: '4' })).toBeNull();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect(screen.getByRole('button', { name: '4' })).toBeTruthy();
  });

  it('supports style tab searchable chain picker, monochrome protection, floating more tools menu, and on-demand layers drawer', () => {
    const { notify } = renderStudio();

    // 步骤 1「画风设定」：搜索载入风格串 + 黑白网点漫净色提示 + 复用 Atelier 复制按钮
    expect(screen.getByRole('tab', { name: /画风设定/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTitle('复制全页公共画风提示词')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '选择风格串' }));
    fireEvent.change(screen.getByRole('textbox', { name: '搜索风格串' }), { target: { value: '清透' } });
    fireEvent.click(screen.getByRole('button', { name: /清透日漫风/ }));
    expect(notify).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '黑白网点漫' }));
    expect(within(screen.getByRole('button', { name: '画幅与模板' })).getByText('黑白')).toBeTruthy();

    // 从画布底部悬浮胶囊的「··· 更多画布工具」里打开画笔，顶栏动态属性条实时显示粗细且不切换右侧标签
    fireEvent.click(screen.getByRole('button', { name: '更多画布工具' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '画笔' }));
    expect(screen.getByText('粗细')).toBeTruthy();
    expect(screen.getByRole('tab', { name: /画风设定/ }).getAttribute('aria-selected')).toBe('true');

    // 单键快捷键依然支持抓手平移与格内移图工具，并在画布光标态体现当前工具
    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    fireEvent.keyDown(window, { key: 'h' });
    expect(stage.className).toContain('cursor-grab');
    fireEvent.keyDown(window, { key: 'm' });
    expect(stage.className).toContain('cursor-move');

    // 切到步骤 3「气泡嵌字」；并通过底部「··· -> 图层与叠图」按需呼出图层浮层（不再占用主标签）
    fireEvent.click(screen.getByRole('tab', { name: /气泡嵌字/ }));
    expect(screen.getByRole('tab', { name: /气泡嵌字/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '更多画布工具' }));
    fireEvent.click(screen.getByRole('button', { name: /图层与叠图/ }));
    expect(screen.getByRole('region', { name: 'PS 图层面板' })).toBeTruthy();
    expect(screen.getAllByText('分镜画格底图').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('手绘图层 1').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('combobox', { name: '图层混合模式' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: '图层不透明度' })).toBeTruthy();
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
    const run = (args: Record<string, unknown>, readOnly = false) => executeAgentCommand(document.body, 'plan_comic_storyboard', args, readOnly);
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
    const cancelled = executeAgentCommand(document.body, 'plan_comic_storyboard', { storyPrompt: '取消' }, false, controller.signal);
    controller.abort();
    finish(response);
    await expect(cancelled).rejects.toThrow();
    expect(await executeAgentCommand(document.body, 'read_comic_page', {}, true)).toMatchObject({ story: '山中阵雨' });

    plan.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = run({ storyPrompt: '旧页', targetPanelCount: 3 });
    expect(plan.mock.calls[2][0]).toMatchObject({ preserveExistingLayout: false, targetPanelCount: 3 });
    fireEvent.click(within(screen.getByLabelText('作品组漫画列表')).getByRole('button', { name: /新建一页/ }));
    finish(response);
    await expect(pending).rejects.toThrow('未写入');
    expect(await executeAgentCommand(document.body, 'read_comic_page', {}, true)).toMatchObject({ story: '' });
    expect(generate).not.toHaveBeenCalled();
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

    // 进入步骤 2「分镜生图」并切换到 AI 整页模式（手动模式的画格快捷条必须自动隐藏）
    fireEvent.click(screen.getByRole('tab', { name: /分镜生图/ }));
    fireEvent.click(screen.getByRole('button', { name: 'AI 整页' }));
    expect(screen.getByRole('button', { name: 'AI 整页' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('toolbar', { name: '分镜格快捷操作' })).toBeNull();
    expect(screen.getByRole('tab', { name: /分镜生图/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: /生成 AI 整页/ })).toBeTruthy();

    // 勾选出场角色并输入剧情，点击 AI 编排分镜与锚点
    fireEvent.click(screen.getByRole('button', { name: /选择出场角色/ }));
    fireEvent.click(screen.getByRole('button', { name: /银发女主/ }));
    fireEvent.change(screen.getByRole('textbox', { name: '漫画整页剧情描述' }), {
      target: { value: '放学后下雨，银发少女递伞给少年' },
    });
    fireEvent.click(screen.getByRole('button', { name: /AI 编排分镜与锚点/ }));

    await waitFor(() => {
      expect(planSpy).toHaveBeenCalledTimes(1);
    });
    expect(planSpy.mock.calls[0][0].castCharacters?.[0]?.name).toBe('银发女主');
    expect(planSpy.mock.calls[0][0].preserveExistingLayout).toBe(true);
    expect(planSpy.mock.calls[0][0].existingGuidePanels?.length).toBeGreaterThan(0);

    // 画布渲染整页可拖锚点，且气泡锚点直接在漫画上可视化显示真实台词气泡（而非盲猜橙色圆点）
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '整页锚点 银发女主-格1' })).toBeTruthy();
      expect(screen.getByText('一起走吧')).toBeTruthy();
      expect(screen.getByText('AI 气泡')).toBeTruthy();
    });

    // 「更多选项」默认收起，移除冗余开发者护栏/切齐开关后保留「严格按画布框线出图」、格缝主题与统一光照词
    const advancedSummary = screen.getByText('更多选项');
    const advancedDetails = advancedSummary.closest('details') as HTMLDetailsElement;
    expect(advancedDetails.open).toBe(false);
    fireEvent.click(advancedSummary);
    expect(screen.queryByRole('button', { name: '上下双区' })).toBeNull();
    expect(screen.queryByRole('button', { name: '破格前景块' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: '自动切齐框线' })).toBeNull();

    const lockSwitch = screen.getByRole('checkbox', { name: '严格按画布框线出图' }) as HTMLInputElement;
    expect(lockSwitch.checked).toBe(true);
    expect(screen.queryByRole('button', { name: '精准锁框' })).toBeNull();
    expect(screen.queryByRole('button', { name: '自由构图' })).toBeNull();
    fireEvent.click(lockSwitch);
    expect(lockSwitch.checked).toBe(false);
    fireEvent.click(lockSwitch);
    expect(lockSwitch.checked).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '黑底回忆杀' }));
    expect(screen.getByRole('button', { name: '黑底回忆杀' }).getAttribute('aria-pressed')).toBe('true');
    const atmosInput = screen.getByRole('textbox', { name: '全页统一环境光照词' }) as HTMLInputElement;
    fireEvent.change(atmosInput, { target: { value: 'warm afternoon library sunlight' } });
    expect(atmosInput.value).toBe('warm afternoon library sunlight');

    // 一键将气泡锚点转为可编辑矢量气泡
    fireEvent.click(screen.getByRole('button', { name: /气泡点转矢量嵌字/ }));
    expect(screen.getByText('当前对白气泡')).toBeTruthy();
    expect(notify).toHaveBeenCalled();
  });

  it('supports Phase 4 two-level comic bookshelf (create book, add page, reorder, open reader)', async () => {
    renderStudio();

    // 点击顶栏书架按钮打开两级漫画书架（默认自带「速写单页集」）
    fireEvent.click(screen.getByRole('button', { name: '打开漫画书架' }));
    expect(screen.getByRole('dialog', { name: '漫画书架与整话阅读' })).toBeTruthy();
    expect(screen.getAllByText('速写单页集').length).toBeGreaterThan(0);

    // 新建一部作品并新增第二页
    fireEvent.click(screen.getByRole('button', { name: /新建作品/ }));
    fireEvent.change(screen.getByRole('textbox', { name: '新作品名称' }), { target: { value: '第 1 话 雨夜车站' } });
    fireEvent.click(screen.getByRole('button', { name: '创建' }));
    expect(screen.getAllByText('第 1 话 雨夜车站').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /新增一页/ }));
    expect(within(screen.getByRole('dialog', { name: '漫画书架与整话阅读' })).getByText('P02')).toBeTruthy();
    expect(within(screen.getByLabelText('作品组漫画列表')).getByText('P02')).toBeTruthy();

    // 切换进入整话连续阅读视图并切回书架，同时验证可编辑工程导入/导出入口存在
    expect(screen.getByRole('button', { name: /导出工程/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /导入工程/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /整话连续阅读/ }));
    expect(screen.getByRole('button', { name: /返回书架/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /返回书架/ }));
    expect(screen.getByRole('button', { name: /整话打包导出 ZIP/ })).toBeTruthy();
  });

  it('exposes batch panel generation, full V5 parameter tuning, rich bubble styling, and custom layout templates', () => {
    renderStudio();

    // 步骤 1「画风设定」中低频「生图参数微调」默认折叠，展开后提供完整的 Seed / Steps / CFG / Sampler / Noise Schedule 微调
    const tuningSummary = screen.getByText('生图参数微调');
    const tuningDetails = tuningSummary.closest('details') as HTMLDetailsElement;
    expect(tuningDetails.open).toBe(false);
    fireEvent.click(tuningSummary);
    const seedInput = screen.getByRole('spinbutton', { name: '随机种子' }) as HTMLInputElement;
    fireEvent.change(seedInput, { target: { value: '123456' } });
    expect(seedInput.value).toBe('123456');
    expect(screen.getByRole('slider', { name: '生图步数' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: '引导强度' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '采样器' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '噪声调度' })).toBeTruthy();

    // 进入步骤 2「分镜生图」确认手动逐格提供「整页生成」一键顺序生图入口
    fireEvent.click(screen.getByRole('tab', { name: /分镜生图/ }));
    expect(screen.getByRole('button', { name: /整页生成/ })).toBeTruthy();

    // 顶栏「画幅与模板」支持将当前分镜保存为自定义模板并删除
    fireEvent.click(screen.getByRole('button', { name: '画幅与模板' }));
    fireEvent.change(screen.getByRole('textbox', { name: '自定义模板名称' }), { target: { value: '我的经典四格' } });
    fireEvent.click(screen.getByRole('button', { name: /存为模板/ }));
    expect(screen.getByText('我的经典四格')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '删除自定义模板 我的经典四格' }));
    expect(screen.queryByText('我的经典四格')).toBeNull();

    // 添加矢量气泡后，右侧属性栏支持字体、旋转、边框粗细与颜色调节
    fireEvent.click(screen.getByRole('button', { name: '画幅与模板' }));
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
    expect(screen.getByRole('button', { name: /开源漫画字体库/ })).toBeTruthy();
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

  it('renders live WYSIWYG bubble anchor with floating toolbar and supports on-demand layers drawer operations', () => {
    renderStudio();

    // 先在步骤 1「生图参数微调」开启「空白气泡 + 先占位」，再切到步骤 2「分镜生图」验证手动模式气泡点所见即所得交互
    fireEvent.click(screen.getByText('生图参数微调'));
    fireEvent.change(screen.getByRole('combobox', { name: '对白与气泡策略' }), { target: { value: 'empty-bubble' } });
    fireEvent.click(screen.getByRole('tab', { name: /分镜生图/ }));
    fireEvent.click(screen.getByRole('button', { name: '添加气泡锚点' }));
    expect(screen.getByText('气泡预演')).toBeTruthy();
    expect(screen.getByRole('toolbar', { name: '气泡快捷编辑条' })).toBeTruthy();

    // 双击画布上的气泡必须立刻弹出原地编辑文本框
    fireEvent.doubleClick(screen.getByText('台词'));
    const inlineBox = screen.getByRole('textbox', { name: '原地编辑文字' }) as HTMLTextAreaElement;
    fireEvent.change(inlineBox, { target: { value: '原地改词成功' } });
    fireEvent.keyDown(inlineBox, { key: 'Enter', ctrlKey: true });
    expect(screen.getByText('原地改词成功')).toBeTruthy();

    // 切到 AI 整页时，手动模式气泡快捷条不得悬空残留
    fireEvent.click(screen.getByRole('button', { name: 'AI 整页' }));
    expect(screen.queryByRole('toolbar', { name: '气泡快捷编辑条' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '手动逐格' }));
    const bubbleTextEl = screen.getByText('原地改词成功');
    fireEvent.pointerDown(bubbleTextEl, { button: 0, clientX: 200, clientY: 200 });
    fireEvent.pointerUp(bubbleTextEl);

    // 一键转为正式矢量漫画气泡，右侧自动切到步骤 3「气泡嵌字」
    fireEvent.click(screen.getByRole('button', { name: '转为正式矢量气泡' }));
    expect(screen.getByText('当前对白气泡')).toBeTruthy();

    // 通过底部悬浮胶囊「··· -> 图层与叠图」按需打开图层浮层，完整保留混合模式、不透明度、新建/删除图层能力
    fireEvent.click(screen.getByRole('button', { name: '更多画布工具' }));
    fireEvent.click(screen.getByRole('button', { name: /图层与叠图/ }));

    const blendSelect = screen.getByRole('combobox', { name: '图层混合模式' }) as HTMLSelectElement;
    fireEvent.change(blendSelect, { target: { value: 'multiply' } });
    expect(blendSelect.value).toBe('multiply');

    const opacitySlider = screen.getByRole('slider', { name: '图层不透明度' }) as HTMLInputElement;
    fireEvent.change(opacitySlider, { target: { value: '65' } });
    expect(opacitySlider.value).toBe('65');

    fireEvent.click(screen.getByRole('button', { name: '新建手绘图层' }));
    expect(screen.getAllByText('手绘图层 2').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: '新建图层组' }));
    expect(screen.getAllByText('图层组 1').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: '删除当前图层' }));
    expect(screen.queryByText('图层组 1')).toBeNull();
  });

  it('flags mixed-in character tags in imported style chains for selection, deletion and undo without extra banners', () => {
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
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('已自动剔除 1 个独立角色槽'));

    const styleInput = screen.getByRole('combobox', { name: '全页公共画风提示词' }) as HTMLTextAreaElement;
    const warningButton = screen.getByRole('button', { name: '选中疑似待删词' });
    const assist = within(warningButton.closest<HTMLElement>('[aria-label="提示词中文翻译"]')!);
    const suspect = () => assist.getByRole('button', { name: /silver hair/ });
    const selectWarnings = () => assist.getByRole('button', { name: '选中疑似待删词' });
    expect(screen.queryByRole('status', { name: '画风角色词提醒' })).toBeNull();
    expect(suspect().getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(selectWarnings());
    for (const name of [/1girl/, /silver hair/, /sailor uniform/]) {
      expect(assist.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('true');
    }
    expect(styleInput.value).toBe(mixedChain.basePrompt);
    fireEvent.click(suspect());
    fireEvent.click(assist.getByRole('button', { name: '删除选中的 Tag' }));
    expect(styleInput.value).toBe('artist:example, anime coloring, silver hair');

    fireEvent.click(assist.getByRole('button', { name: '撤销' }));
    expect(styleInput.value).toBe(mixedChain.basePrompt);
    fireEvent.click(selectWarnings());
    fireEvent.click(assist.getByRole('button', { name: '删除选中的 Tag' }));
    expect(styleInput.value).toBe('artist:example, anime coloring');
    expect(assist.queryByRole('button', { name: '选中疑似待删词' })).toBeNull();
  });

  it('exposes clickable anchor switchers and structured comic anchor commands for the AI assistant', async () => {
    renderStudio();
    const appScope = document.querySelector<HTMLElement>('[data-agent-view="comic"]');
    expect(appScope).toBeTruthy();

    const commandNames = getAgentCommands(appScope).map(cmd => cmd.name);
    expect(commandNames).toEqual(expect.arrayContaining(['list_comic_anchors', 'add_comic_anchor', 'update_comic_anchor']));

    // 通过结构化命令直接添加角色锚点 1 与 2，并分别切回编辑（手动逐格模式）
    await executeAgentCommand(appScope, 'add_comic_anchor', { kind: 'character', label: '主角甲', prompt: '1boy, black hair', x: 0.3, y: 0.5 }, false);
    await executeAgentCommand(appScope, 'add_comic_anchor', { kind: 'character', label: '女主乙', prompt: '1girl, silver hair', x: 0.7, y: 0.5 }, false);

    const switch1 = await screen.findByRole('button', { name: '切换到锚点 1：主角甲' });
    const switch2 = await screen.findByRole('button', { name: '切换到锚点 2：女主乙' });
    expect(switch2.getAttribute('aria-expanded')).toBe('true');

    // 点击原生切换按钮可切回锚点 1，再通过命令直接按序号更新锚点 2
    fireEvent.click(switch1);
    expect(switch1.getAttribute('aria-expanded')).toBe('true');
    expect(switch2.getAttribute('aria-expanded')).toBe('false');

    await executeAgentCommand(appScope, 'update_comic_anchor', { index: 2, prompt: '1girl, silver hair, smiling' }, false);
    const listed = await executeAgentCommand(appScope, 'list_comic_anchors', {}, true) as { anchors: Array<{ index: number; label: string; prompt: string; selected: boolean }> };
    expect(listed.anchors).toHaveLength(2);
    expect(listed.anchors[1]).toMatchObject({ index: 2, label: '女主乙', prompt: '1girl, silver hair, smiling', selected: true });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '切换到锚点 2：女主乙' }).getAttribute('aria-expanded')).toBe('true');
    });

    // 切到 AI 整页模式同样支持结构化添加、切换与按序号更新锚点
    fireEvent.click(screen.getByRole('button', { name: 'AI 整页' }));
    await executeAgentCommand(appScope, 'add_comic_anchor', { kind: 'character', label: '整页角色一', prompt: '1girl, red scarf' }, false);
    await executeAgentCommand(appScope, 'add_comic_anchor', { kind: 'character', label: '整页角色二', prompt: '1boy, glasses' }, false);
    const aiSwitch1 = await screen.findByRole('button', { name: '切换到锚点 1：整页角色一' });
    fireEvent.click(aiSwitch1);
    expect(aiSwitch1.getAttribute('aria-expanded')).toBe('true');
  });
});

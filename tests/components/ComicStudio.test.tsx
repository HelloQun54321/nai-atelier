// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';
import { ComicStudio } from '../../components/comic/ComicStudio';
import { promptAgentService } from '../../services/promptAgent';
import { executeAgentClientOperation, executeAgentCommand, getAgentCommands } from '../../services/agentCommands';
import { getComicAgentSnapshot, subscribeComicAgentSnapshot } from '../../services/comicAgentContext';
import * as comicAssets from '../../services/comic/comicAssets';
import * as comicFonts from '../../services/comic/comicFonts';
import * as comicInpaintService from '../../services/comicInpaintService';
import * as bubbleCleaner from '../../services/comic/comicBubbleCleaner';
import { api } from '../../services/api';
import * as comicExporter from '../../services/comic/comicExporter';
import * as fileDownload from '../../services/fileDownload';
import * as generationSeries from '../../services/generationSeries';
import { naiKeyVault } from '../../services/naiKeyVault';
import * as naiKeyPool from '../../services/naiKeyPool';
import * as naiService from '../../services/naiService';
import * as anlasBudget from '../../services/anlasBudget';
import * as naiChannel from '../../services/naiChannel';
import * as naiRuntime from '../../services/naiRuntime';
import * as comicPageEngine from '../../services/comic/comicPageEngine';
import * as comicLayoutTemplateRenderer from '../../services/comic/comicLayoutTemplateRenderer';
import * as comicInpaintEngine from '../../services/comic/comicInpaintEngine';
import {
  broadcastComicCrossTabEvent,
  comicBookshelfService,
  readLocalBookshelfCache,
  type ComicCrossTabEvent,
} from '../../services/comic/comicBookshelfService';
import * as comicBookshelfServiceModule from '../../services/comic/comicBookshelfService';
import { buildDefaultComicBookSpec, createComicBook, type ComicBook } from '../../services/comic/comicBookshelf';
import { createGuidePanelsFromTemplate, createInitialComicDraft, rectToPolygon } from '../../services/comic/comicGeometry';
import {
  loadComicTemplateLibraryPrefs,
  loadCustomComicTemplates,
  saveCustomComicTemplate,
} from '../../services/comic/comicCustomTemplates';
import { loadComicDraft, saveComicDraft } from '../../services/comic/comicStorage';
import { getGuidePanelPolygon } from '../../services/comic/comicLayoutTemplateRenderer';
import type { PromptChain } from '../../types';
import type {
  ComicAgentGeneratePageResult,
  ComicAnchor,
  ComicBookCastMember,
  ComicPageDraft,
} from '../../services/comic/comicTypes';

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
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })));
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

  const makeLegacyAnchor = (
    overrides: Partial<ComicAnchor> & Pick<ComicAnchor, 'id' | 'kind' | 'label'>,
  ): ComicAnchor => ({
    prompt: '',
    negativePrompt: '',
    x: 0.5,
    y: 0.4,
    enabled: true,
    ...overrides,
  });

  const renderWithDraftPage = async (page: ComicPageDraft, bookId = 'book-legacy-1') => {
    const book = createComicBook('旧草稿测试', [page], { id: bookId });
    book.revision = 1;
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [book], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async bookArg => ({ ok: true, book: bookArg, syncedToServer: true }));
    const utils = renderStudio();
    await waitFor(async () => {
      const pageInfo = await executeAgentCommand('read_comic_page', {}, true) as { pageId: string };
      expect(pageInfo.pageId).toBe(page.id);
    });
    return utils;
  };

  it('switches P02 to P01 and preserves edits during a rapid round trip', async () => {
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
    await expect(edit({ panelId: panels[0].id }, true)).rejects.toThrow('只读');
    await expect(edit({ panelId: 'stale' })).rejects.toThrow('画格');
    await expect(edit({ pageId: 'old-page', panelId: panels[0].id })).rejects.toThrow('切换');
    expect((await read()).creationMode).toBe('manual');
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

  it('starts at Step 1 style tab for blank pages, steps into panel generation with anchors, and supports left page strip & Delete/Undo', () => {
    renderStudio();
    // 新页默认停在步骤 1「画风设定」，顶栏无返回实验室按钮；多格页默认选中第 1 格且旧选格悬浮条已移除
    expect(screen.queryByRole('button', { name: '返回实验室' })).toBeNull();
    expect(screen.queryByRole('toolbar', { name: '当前格快捷操作' })).toBeNull();
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('tab', { name: /图层/ })).toBeNull();
    // 作品组漫画页竖向滚动条默认可见，且支持直接新增一页
    const pageStrip = screen.getByLabelText('作品组漫画列表');
    expect(within(pageStrip).getByText('01')).toBeTruthy();
    fireEvent.click(within(pageStrip).getByRole('button', { name: '新建页' }));
    expect(within(pageStrip).getByText('02')).toBeTruthy();

    // Tab 1 正面词按方案 A 默认展开，负面词默认折叠；空提示词时禁用原因只保留在按钮 title，不渲染黄色提示字
    expect(screen.getByRole('button', { name: /^正面词/ }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /^负面词/ }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('group', { name: '创作模式' })).toBeNull();
    const styleGenerateButton = screen.getByRole('button', { name: '生成整页' }) as HTMLButtonElement;
    expect(styleGenerateButton.disabled).toBe(true);
    expect(styleGenerateButton.title).toBe('请先填写全页画风或分镜描述');
    expect(screen.queryByText('请先点选一格')).toBeNull();
    expect(screen.queryByText('请先填写全页画风或分镜描述')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    expect(screen.getByRole('tab', { name: /^后期/ }).getAttribute('aria-selected')).toBe('true');
    const layersGenerateButton = screen.getByRole('button', { name: '生成整页' }) as HTMLButtonElement;
    expect(layersGenerateButton.disabled).toBe(true);
    expect(layersGenerateButton.title).toBe('请先填写全页画风或分镜描述');
    expect(screen.queryByText('请先填写全页画风或分镜描述')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    expect(screen.getByRole('tab', { name: /^分镜/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('button', { name: '生成与模式设置' })).toBeNull();
    // 多格页打开即默认选中第 1 格，直接展示第 1 格分镜表单，不出现未选空白态
    expect(screen.queryByText('请点选画格或顶部格号条')).toBeNull();
    expect(screen.getByRole('button', { name: '切换到第 1 格' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('第 1 格')).toBeNull();
    expect(screen.getByRole('button', { name: '整页底图' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '分镜格更多操作' })).toBeTruthy();
    expect(screen.queryByRole('slider', { name: '重绘强度' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '整页底图' }));
    expect(screen.getByRole('button', { name: '上传整页底图' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '从历史选整页图' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '整页底图' }));
    // 分镜页负面词默认折叠，点击标题行原地展开
    const panelNegativeToggle = screen.getByRole('button', { name: /^负面词/ });
    expect(panelNegativeToggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('combobox', { name: '本格补充负面词（可选）' })).toBeNull();
    fireEvent.click(panelNegativeToggle);
    expect(panelNegativeToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('combobox', { name: '本格补充负面词（可选）' })).toBeTruthy();
    const panelGenerateButton = screen.getByRole('button', { name: '生成整页' }) as HTMLButtonElement;
    expect(panelGenerateButton.disabled).toBe(true);
    expect(panelGenerateButton.title).toBe('请先填写全页画风或分镜描述');
    expect(screen.queryByText('请先填写全页画风或分镜描述')).toBeNull();
    // 复用 Atelier 提示词框外操作（提示词为空时不渲染 Tag 单元区与翻译栏）
    expect(screen.getByTitle('复制本格画面描述')).toBeTruthy();

    // 通过「+ 角色」统一选择面板从角色库加入角色锚点，可继续「+ 角色」新建第二个定位点，且画布锚点落在第 1 格高度内
    fireEvent.click(screen.getByRole('button', { name: '添加角色定位' }));
    fireEvent.click(screen.getByRole('button', { name: /银发女主/ }));
    expect(screen.getByText('已用 1 / 建议 12')).toBeTruthy();
    // 分镜页不再渲染独立迷你舞台；锚点手风琴原地展开并直接呈现名称与提示词编辑
    expect(screen.queryByRole('button', { name: '定位点 银发女主' })).toBeNull();
    const anchorExpandBtn = screen.getAllByRole('button', { name: '展开或收起定位点 1：银发女主' })[0];
    expect(anchorExpandBtn.getAttribute('aria-expanded')).toBe('true');
    const anchorRow = anchorExpandBtn.closest('.appearance-group') as HTMLElement;
    expect((within(anchorRow).getByRole('textbox', { name: '定位点名称' }) as HTMLInputElement).value).toBe('银发女主');
    const canvasPin = screen.getByRole('button', { name: '画布定位点 银发女主' });
    const pinTopPercent = parseFloat(canvasPin.style.top);
    expect(pinTopPercent).toBeGreaterThan(5);
    expect(pinTopPercent).toBeLessThan(30);

    fireEvent.click(screen.getByRole('button', { name: '添加角色定位' }));
    fireEvent.click(screen.getByRole('button', { name: '直接新建角色定位' }));
    expect(screen.getByText('已用 2 / 建议 12')).toBeTruthy();

    // 点击格号条切换到第 2 格：当前格按钮高亮且不再有重复标题或可编辑格名输入框；菜单在切格与删格后关闭
    fireEvent.click(screen.getByRole('button', { name: '切换到第 2 格' }));
    expect(screen.getByRole('button', { name: '切换到第 2 格' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('第 2 格')).toBeNull();
    expect(screen.getByRole('button', { name: '分镜格更多操作' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: '分镜格名称' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '分镜格更多操作' }));
    expect(screen.getByRole('slider', { name: '画格旋转角度' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    expect(screen.queryByRole('slider', { name: '画格旋转角度' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '切换到第 2 格' }));
    // Delete 键删除当前格，撤销恢复
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(screen.queryByRole('button', { name: '切换到第 4 格' })).toBeNull();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect(screen.getByRole('button', { name: '切换到第 4 格' })).toBeTruthy();
    // 从更多操作菜单点击删除后菜单关闭，撤销恢复
    fireEvent.click(screen.getByRole('button', { name: '切换到第 2 格' }));
    fireEvent.click(screen.getByRole('button', { name: '分镜格更多操作' }));
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    expect(screen.queryByRole('slider', { name: '画格旋转角度' })).toBeNull();
    expect(screen.queryByRole('button', { name: '切换到第 4 格' })).toBeNull();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect(screen.getByRole('button', { name: '切换到第 4 格' })).toBeTruthy();
  });

  it('supports style tab searchable chain picker, monochrome protection, and core-only shortcuts', async () => {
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
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '选择风格串' })).toBeNull());

    // 顶栏工具条只保留核心工具：不再有「更多画布工具」与工具选项浮动条
    expect(screen.queryByRole('button', { name: '更多画布工具' })).toBeNull();
    expect(screen.queryByRole('toolbar', { name: '工具选项' })).toBeNull();
    expect(screen.getByRole('tab', { name: /^设定/ }).getAttribute('aria-selected')).toBe('true');

    // 已移除的工具不能通过旧快捷键接管画布。
    fireEvent.keyDown(window, { key: 't' });
    for (const key of ['h', 'z', 'p', 'e', 's', 'm']) {
      fireEvent.keyDown(window, { key });
      expect(screen.getByRole('button', { name: '添加文字' }).getAttribute('aria-pressed')).toBe('true');
    }
    fireEvent.keyDown(window, { key: 'v' });
    expect(screen.getByRole('button', { name: '选择与移动' }).getAttribute('aria-pressed')).toBe('true');

    // 切到步骤 3「后期」，右上不再出现浮动图层抽屉
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    expect(screen.getByRole('tab', { name: /^后期/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('region', { name: 'PS 图层面板' })).toBeNull();
    expect(screen.queryByText('图层与叠加图片')).toBeNull();
    expect(screen.getByRole('button', { name: '去字遮字' })).toBeTruthy();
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

    // 通过页条快捷样式菜单新增空白画布页，验证新建页生效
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

  it('exposes single generate action, full V5 parameter tuning, rich bubble styling, and custom layout templates', async () => {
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
    expect(screen.queryByRole('button', { name: /下一步：分镜/ })).toBeNull();

    const readColor = async () => (await executeAgentCommand('read_comic_page', {}, true) as { colorPreference: string }).colorPreference;
    const colors = within(screen.getByRole('group', { name: '画面偏好' }));
    expect(colors.getByRole('button', { name: '自动' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(colors.getByRole('button', { name: '黑白' }));
    expect(await readColor()).toBe('monochrome');
    fireEvent.click(colors.getByRole('button', { name: '自动' }));
    expect(await readColor()).toBe('auto');
    const bubbleGroup = screen.getByRole('group', { name: '气泡方式' });
    expect(within(bubbleGroup).getByRole('button', { name: '后期加气泡' })).toBeTruthy();
    expect(within(bubbleGroup).getByRole('button', { name: 'AI 出气泡' })).toBeTruthy();
    expect(screen.queryByText('创作模式')).toBeNull();
    expect(screen.queryByText('色彩模式')).toBeNull();
    expect(screen.queryByText('页面底色')).toBeNull();
    expect(screen.queryByRole('dialog', { name: '生成与模式设置' })).toBeNull();

    // 「分镜方式」分段切换：默认按框线出图（infill），可切到 AI 自由排版（txt2img）并切回
    const layoutModeGroup = screen.getByRole('group', { name: '分镜方式' });
    expect(within(layoutModeGroup).getByRole('button', { name: '按框线出图' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(layoutModeGroup).getByRole('button', { name: 'AI 自由排版' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(within(layoutModeGroup).getByRole('button', { name: 'AI 自由排版' }));
    expect(within(screen.getByRole('group', { name: '分镜方式' })).getByRole('button', { name: '按框线出图' }).getAttribute('aria-pressed')).toBe('false');
    expect(within(screen.getByRole('group', { name: '分镜方式' })).getByRole('button', { name: 'AI 自由排版' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(screen.getByRole('group', { name: '分镜方式' })).getByRole('button', { name: '按框线出图' }));
    expect(within(screen.getByRole('group', { name: '分镜方式' })).getByRole('button', { name: '按框线出图' }).getAttribute('aria-pressed')).toBe('true');

    // 进入步骤 2「分镜生图」：底部只保留单颗整页主生成按钮，不再提供批量生成按钮
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    expect(screen.getByRole('button', { name: '生成整页' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /生成剩余|全部重新生成/ })).toBeNull();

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

    // 添加矢量气泡后，工作台属性栏支持字体、旋转、边框粗细与颜色调节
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
    const editor = screen.getByRole('textbox', { name: '原地编辑文字' });
    expect(document.activeElement).toBe(editor);
    fireEvent.change(editor, { target: { value: '好久不见！' } });
    fireEvent.blur(editor);
    expect(screen.getByRole('combobox', { name: '气泡字体' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '爆裂吼叫' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /更多样式/ }));
    expect(screen.getByRole('button', { name: '意识放射' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '心理双线' })).toBeTruthy();
    // 后期页通过「管理字体」打开标准 operation-dialog 字体库模态框
    const bubbleSection = screen.getByText('当前对白气泡').closest('section') as HTMLElement;
    fireEvent.click(within(bubbleSection).getByRole('button', { name: '管理字体' }));
    const fontDialog = screen.getByRole('dialog', { name: '字体库' });
    expect(fontDialog.className).toContain('operation-dialog');
    expect(within(fontDialog).getByRole('button', { name: '导入本机字体' })).toBeTruthy();
    fireEvent.click(within(fontDialog).getByRole('button', { name: '关闭字体库' }));
    expect(screen.queryByRole('dialog', { name: '字体库' })).toBeNull();
    // 画布悬浮条保持极简：无形状弹层与尾巴切换，复制气泡仍在，字号上限 56
    const floatingBar = screen.getByRole('toolbar', { name: '气泡快捷编辑条' });
    expect(within(floatingBar).queryByRole('button', { name: '切换气泡样式' })).toBeNull();
    expect(within(floatingBar).queryByRole('button', { name: '切换气泡尾巴' })).toBeNull();
    expect(within(floatingBar).getByRole('button', { name: '复制气泡' })).toBeTruthy();
    const bubbleFontSlider = screen.getByRole('slider', { name: '气泡字号' }) as HTMLInputElement;
    expect(bubbleFontSlider.max).toBe('56');
    fireEvent.change(bubbleFontSlider, { target: { value: '54' } });
    fireEvent.click(within(floatingBar).getByRole('button', { name: '放大字号' }));
    fireEvent.click(within(floatingBar).getByRole('button', { name: '放大字号' }));
    expect(screen.getByText('56px')).toBeTruthy();
    const styleDetailsSummary = screen.getByText('更多外观');
    expect((styleDetailsSummary.closest('details') as HTMLDetailsElement).open).toBe(false);
    fireEvent.click(styleDetailsSummary);
    expect(screen.getByRole('slider', { name: '气泡旋转角度' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: '气泡边框粗细' })).toBeTruthy();
    expect(screen.getByLabelText('气泡底色')).toBeTruthy();
    // Tab 3 使用极简「去字遮字」区块，不再有旧四宫格添加入口与贴纸网格
    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    expect(within(inspectorAside).getByRole('button', { name: '去字遮字' })).toBeTruthy();
    for (const label of ['添加气泡', '添加文字', '添加贴纸', '添加图片']) {
      expect(within(inspectorAside).queryByRole('button', { name: label })).toBeNull();
    }
    expect(screen.queryByText('当前贴纸')).toBeNull();
    expect(screen.queryByText('素材库')).toBeNull();
    expect(screen.queryByText('独立图片图层')).toBeNull();

    // 极简悬浮条复制气泡：轻微错位生成新气泡并自动选中，撤销一步还原
    const readPage = async () => await executeAgentCommand('read_comic_page', {}, true) as {
      bubbles: Array<{ id: string; x: number; y: number; text: string }>;
      selection: { kind: string; id: string } | null;
    };
    const beforeCopy = await readPage();
    const sourceBubble = beforeCopy.bubbles[0];
    expect(sourceBubble.text).toBe('好久不见！');
    fireEvent.click(within(screen.getByRole('toolbar', { name: '气泡快捷编辑条' })).getByRole('button', { name: '复制气泡' }));
    const afterCopy = await readPage();
    expect(afterCopy.bubbles).toHaveLength(2);
    const copiedBubble = afterCopy.bubbles.find(item => item.id !== sourceBubble.id)!;
    expect(copiedBubble.x).toBeCloseTo(Math.min(0.92, sourceBubble.x + 0.03), 5);
    expect(copiedBubble.y).toBeCloseTo(Math.min(0.92, sourceBubble.y + 0.03), 5);
    expect(afterCopy.selection).toMatchObject({ kind: 'bubble', id: copiedBubble.id });
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect((await readPage()).bubbles).toHaveLength(1);
  });

  it('renders ai-bubble anchors as point pins synced with inspector cards and keeps bubble cards to dialogue and supplement prompt only', async () => {
    renderStudio();

    // 顶层气泡方式切 AI 出气泡，进入步骤 2「分镜」选中画格后添加气泡定位点
    fireEvent.click(within(screen.getByRole('group', { name: '气泡方式' })).getByRole('button', { name: 'AI 出气泡' }));
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    fireEvent.click(screen.getByRole('button', { name: '添加气泡定位' }));

    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    const bubblePins = Array.from(stage.querySelectorAll<HTMLButtonElement>('button[data-anchor-kind="bubble"]'));
    expect(bubblePins).toHaveLength(1);
    expect(bubblePins[0].getAttribute('data-anchor-index')).toBe('1');
    // 点状锚点取代虚线气泡预演，选中后也不弹气泡快捷编辑条
    expect(screen.queryByText('气泡预演')).toBeNull();
    expect(screen.queryByRole('toolbar', { name: '气泡快捷编辑条' })).toBeNull();

    // 再添加一个角色锚点，画布点状锚点与工作台折叠卡片 1-based 序号 1:1 对齐
    fireEvent.click(screen.getByRole('button', { name: '添加角色定位' }));
    fireEvent.click(screen.getByRole('button', { name: '直接新建角色定位' }));
    expect(
      Array.from(stage.querySelectorAll<HTMLButtonElement>('button[data-anchor-kind]'))
        .map(pin => [pin.getAttribute('data-anchor-kind'), pin.getAttribute('data-anchor-index')]),
    ).toEqual([
      ['bubble', '1'],
      ['character', '2'],
    ]);
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 1：气泡定位 1' })[0].getAttribute('aria-expanded')).toBe('false');
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 2：角色定位 1' })[0].getAttribute('aria-expanded')).toBe('true');

    // 点击画布任意锚点：同步选中并展开工作台对应折叠卡片
    const pinsAfterAdd = Array.from(stage.querySelectorAll<HTMLButtonElement>('button[data-anchor-kind]'));
    fireEvent(pinsAfterAdd[0], new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 160, clientY: 140 }));
    fireEvent.pointerUp(stage, { button: 0, clientX: 160, clientY: 140 });
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 1：气泡定位 1' })[0].getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 2：角色定位 1' })[0].getAttribute('aria-expanded')).toBe('false');
    await waitFor(async () => {
      const info = await executeAgentCommand('read_comic_page', {}, true) as {
        selection: { kind: string; panelId?: string } | null;
        panels: Array<{ id: string }>;
      };
      expect(info.selection).toMatchObject({ kind: 'panel-anchor', panelId: info.panels[0].id });
    });

    fireEvent(pinsAfterAdd[1], new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 180, clientY: 170 }));
    fireEvent.pointerUp(stage, { button: 0, clientX: 180, clientY: 170 });
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 2：角色定位 1' })[0].getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 1：气泡定位 1' })[0].getAttribute('aria-expanded')).toBe('false');

    fireEvent(pinsAfterAdd[0], new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 160, clientY: 140 }));
    fireEvent.pointerUp(stage, { button: 0, clientX: 160, clientY: 140 });
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 1：气泡定位 1' })[0].getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('toolbar', { name: '气泡快捷编辑条' })).toBeNull();

    // 气泡定位点卡片只保留台词与补充提示词，不渲染 12 款款式选择器与后期转换按钮
    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    expect(within(inspectorAside).getByText('台词')).toBeTruthy();
    const dialogueInput = within(inspectorAside).getByRole('textbox', { name: '台词' }) as HTMLInputElement;
    expect(dialogueInput.placeholder).toBe('留空 = AI 画空泡；填词 = AI 直出文字');
    expect(within(inspectorAside).getByText('补充提示词')).toBeTruthy();
    const supplementInput = within(inspectorAside).getByPlaceholderText('选填，默认普通黑边白底对白泡（如 spiky shout bubble）') as HTMLTextAreaElement;
    expect(supplementInput.placeholder).toBe('选填，默认普通黑边白底对白泡（如 spiky shout bubble）');
    expect(within(inspectorAside).queryByText('气泡设置')).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '转为后期文字' })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '转为可编辑气泡' })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: /更多样式/ })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '收起样式' })).toBeNull();
    for (const shapeLabel of ['蓬松对白', '标准椭圆', '爆裂吼叫', '思考云朵']) {
      expect(within(inspectorAside).queryByRole('button', { name: shapeLabel })).toBeNull();
    }

    // 台词直接写回气泡锚点；补充提示词同样绑定锚点 prompt
    fireEvent.change(dialogueInput, { target: { value: '右卡改词成功' } });
    fireEvent.change(supplementInput, { target: { value: 'spiky shout bubble' } });
    const listedAfterEdit = await executeAgentCommand('list_comic_anchors', {}, true) as {
      anchors: Array<{ kind: string; prompt?: string; bubbleText?: string }>;
    };
    const editedBubble = listedAfterEdit.anchors.find(anchor => anchor.kind === 'bubble');
    expect(editedBubble?.bubbleText).toBe('右卡改词成功');
    expect(editedBubble?.prompt).toBe('spiky shout bubble');

    // 删除气泡定位点后：画布气泡锚点移除，剩余角色锚点与工作台列表同步重排为 1 号
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '删除定位点 1：气泡定位 1' }));
    expect(stage.querySelectorAll('button[data-anchor-kind="bubble"]')).toHaveLength(0);
    expect(
      Array.from(stage.querySelectorAll<HTMLButtonElement>('button[data-anchor-kind]'))
        .map(pin => [pin.getAttribute('data-anchor-kind'), pin.getAttribute('data-anchor-index')]),
    ).toEqual([
      ['character', '1'],
    ]);
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 1：角色定位 1' })[0]).toBeTruthy();
  });

  it('ignores space panning and non-left clicks on canvas anchors, and undoes a completed anchor drag in one step', async () => {
    const page = createInitialComicDraft();
    page.panels[0].anchors = [
      makeLegacyAnchor({ id: 'drag-anchor', kind: 'character', label: '拖拽角色', x: 0.5, y: 0.4 }),
    ];
    await renderWithDraftPage(page);
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));

    const stage = screen.getByRole('application', { name: '漫画分镜画布' }) as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON: () => ({}),
    });
    const readAnchor = async () => {
      const listed = await executeAgentCommand('list_comic_anchors', {}, true) as {
        anchors: Array<{ id?: string; x: number; y: number }>;
      };
      return listed.anchors[0];
    };
    const original = await readAnchor();

    // 空格平移期间左键按在锚点上只平移视口，不误拖锚点
    fireEvent.keyDown(window, { code: 'Space' });
    fireEvent(stage.querySelector<HTMLButtonElement>('button[data-anchor-kind="character"]')!, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 160, clientY: 150 }));
    fireEvent(stage, new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 240, clientY: 210 }));
    fireEvent(stage, new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 240, clientY: 210 }));
    fireEvent.keyUp(window, { code: 'Space' });
    expect((await readAnchor()).x).toBeCloseTo(original.x, 5);
    expect((await readAnchor()).y).toBeCloseTo(original.y, 5);

    // 非左键点击锚点不进入拖拽
    fireEvent(stage.querySelector<HTMLButtonElement>('button[data-anchor-kind="character"]')!, new MouseEvent('pointerdown', { bubbles: true, button: 2, clientX: 160, clientY: 150 }));
    fireEvent(stage, new MouseEvent('pointermove', { bubbles: true, button: 2, clientX: 240, clientY: 210 }));
    fireEvent(stage, new MouseEvent('pointerup', { bubbles: true, button: 2, clientX: 240, clientY: 210 }));
    expect((await readAnchor()).x).toBeCloseTo(original.x, 5);
    expect((await readAnchor()).y).toBeCloseTo(original.y, 5);

    // 从锚点标签偏移处拖动零跳变：横向位移生效、纵向保持不瞬移；pointercancel 回滚且不进撤销栈
    fireEvent(stage.querySelector<HTMLButtonElement>('button[data-anchor-kind="character"]')!, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 200, clientY: 250 }));
    fireEvent(stage, new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 300, clientY: 250 }));
    const offsetDragged = await readAnchor();
    expect(offsetDragged.x).not.toBeCloseTo(original.x, 4);
    expect(offsetDragged.y).toBeCloseTo(original.y, 5);
    fireEvent(stage, new MouseEvent('pointercancel', { bubbles: true, button: 0, clientX: 300, clientY: 250 }));
    const canceled = await readAnchor();
    expect(canceled.x).toBeCloseTo(original.x, 5);
    expect(canceled.y).toBeCloseTo(original.y, 5);

    // 正常左键拖动后，一次 Ctrl+Z 精准回到拖动前坐标
    fireEvent(stage.querySelector<HTMLButtonElement>('button[data-anchor-kind="character"]')!, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 200, clientY: 200 }));
    fireEvent(stage, new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 260, clientY: 240 }));
    fireEvent(stage, new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 260, clientY: 240 }));
    const dragged = await readAnchor();
    expect(dragged.x).not.toBeCloseTo(original.x, 4);
    expect(dragged.y).not.toBeCloseTo(original.y, 4);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    const undone = await readAnchor();
    expect(undone.x).toBeCloseTo(original.x, 5);
    expect(undone.y).toBeCloseTo(original.y, 5);
  });

  it('rejects add_comic_anchor with an unsupported kind instead of silently creating a character anchor', async () => {
    renderStudio();
    await expect(
      executeAgentCommand('add_comic_anchor', { kind: 'scene', label: '走廊', prompt: 'school hallway', x: 0.5, y: 0.5 }, false),
    ).rejects.toThrow(/不支持的定位点类型「scene」.*character 或 bubble/);
    const listed = await executeAgentCommand('list_comic_anchors', {}, true) as { anchors: unknown[] };
    expect(listed.anchors).toHaveLength(0);
  });

  it('creates bubble anchors without forcing a legacy bubbleShape so neutral prompt tags apply by default', async () => {
    renderStudio();
    const created = await executeAgentCommand(
      'add_comic_anchor',
      { kind: 'bubble', label: '气泡', bubbleText: '喂', x: 0.5, y: 0.2 },
      false,
    ) as { anchor?: { kind?: string; bubbleShape?: string } };
    expect(created.anchor?.kind).toBe('bubble');
    expect(created.anchor?.bubbleShape).toBeUndefined();
  });

  it('keeps canvas anchor indexes aligned with the inspector 1-based list when earlier anchors are disabled', async () => {
    const page = createInitialComicDraft();
    page.panels[0].anchors = [
      makeLegacyAnchor({ id: 'a-disabled', kind: 'character', label: '停用角色', enabled: false, x: 0.3, y: 0.4 }),
      makeLegacyAnchor({ id: 'a-visible', kind: 'character', label: '启用角色', x: 0.6, y: 0.4 }),
      makeLegacyAnchor({ id: 'a-scene', kind: 'scene', label: '走廊背景', x: 0.5, y: 0.6 }),
    ];
    await renderWithDraftPage(page);
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));

    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    const pins = Array.from(stage.querySelectorAll<HTMLButtonElement>('button[data-anchor-kind]'));
    expect(pins.map(pin => [pin.getAttribute('data-anchor-kind'), pin.getAttribute('data-anchor-index')])).toEqual([
      ['character', '2'],
      ['scene', '3'],
    ]);
    expect(pins[0].getAttribute('aria-label')).toBe('画布定位点 启用角色');
    expect(pins[1].getAttribute('aria-label')).toBe('画布定位点 走廊背景');
    // 前置禁用锚点仍占用工作台列表 1 号位，画布可见锚点不因过滤重新从 1 编号
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 1：停用角色' })[0]).toBeTruthy();
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 2：启用角色' })[0]).toBeTruthy();
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 3：走廊背景' })[0]).toBeTruthy();
  });

  it('hides legacy bubble anchors on the canvas in clean-vector mode while keeping them viewable and deletable in the inspector', async () => {
    const page = createInitialComicDraft();
    page.dialogueMode = 'clean-vector';
    page.panels[0].anchors = [
      makeLegacyAnchor({ id: 'legacy-bubble-1', kind: 'bubble', label: '旧气泡甲', bubbleText: '旧台词甲', x: 0.25, y: 0.2 }),
      makeLegacyAnchor({ id: 'legacy-bubble-2', kind: 'bubble', label: '旧气泡乙', bubbleText: '旧台词乙', x: 0.75, y: 0.22 }),
    ];
    await renderWithDraftPage(page);
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));

    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    // clean-vector 模式画布隐藏历史气泡锚点
    expect(stage.querySelectorAll('button[data-anchor-kind="bubble"]')).toHaveLength(0);
    // 工作台列表保留展示并标记「后期模式忽略」
    expect(screen.getAllByText('后期模式忽略')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 1：旧气泡甲' })[0]).toBeTruthy();
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 2：旧气泡乙' })[0]).toBeTruthy();

    // 历史气泡锚点仍可直接删除
    fireEvent.click(screen.getByRole('button', { name: '删除定位点 2：旧气泡乙' }));
    expect(screen.getAllByText('后期模式忽略')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '展开或收起定位点 2：旧气泡乙' })).toBeNull();

    // 展开剩余卡片可查看台词与补充提示词，不提供 12 款样式选择器与后期转换按钮
    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    fireEvent.click(screen.getAllByRole('button', { name: '展开或收起定位点 1：旧气泡甲' })[0]);
    expect((within(inspectorAside).getByRole('textbox', { name: '台词' }) as HTMLInputElement).value).toBe('旧台词甲');
    expect(within(inspectorAside).getByPlaceholderText('选填，默认普通黑边白底对白泡（如 spiky shout bubble）')).toBeTruthy();
    expect(within(inspectorAside).queryByText('气泡设置')).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '转为可编辑气泡' })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '转为后期文字' })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: /更多样式/ })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '收起样式' })).toBeNull();

    // 剩余历史气泡锚点同样可直接删除
    fireEvent.click(screen.getByRole('button', { name: '删除定位点 1：旧气泡甲' }));
    expect(screen.queryByText('后期模式忽略')).toBeNull();
    const listedAfterDelete = await executeAgentCommand('list_comic_anchors', {}, true) as {
      anchors: Array<{ kind: string }>;
    };
    expect(listedAfterDelete.anchors).toHaveLength(0);
    const pageAfter = await executeAgentCommand('read_comic_page', {}, true) as {
      bubbles: Array<{ text: string }>;
    };
    expect(pageAfter.bubbles).toHaveLength(0);
  });

  it('removes scene anchor add button and overlay legend while keeping legacy scene anchors renderable, editable and deletable', async () => {
    const page = createInitialComicDraft();
    page.panels[0].anchors = [
      makeLegacyAnchor({ id: 'legacy-scene', kind: 'scene', label: '走廊背景', prompt: 'school hallway', x: 0.45, y: 0.55 }),
    ];
    await renderWithDraftPage(page);
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));

    // 工作台不再提供「添加场景定位」与旧「叠框」图例
    expect(screen.queryByRole('button', { name: '添加场景定位' })).toBeNull();
    expect(screen.queryByText('叠框')).toBeNull();

    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    const scenePin = stage.querySelector<HTMLButtonElement>('button[data-anchor-kind="scene"]');
    expect(scenePin).not.toBeNull();
    expect(scenePin!.getAttribute('data-anchor-index')).toBe('1');
    expect(scenePin!.getAttribute('aria-label')).toBe('画布定位点 走廊背景');

    // 点击画布旧场景锚点可同步选中并展开工作台卡片，名称可编辑
    fireEvent(scenePin!, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 140, clientY: 160 }));
    fireEvent.pointerUp(stage, { button: 0, clientX: 140, clientY: 160 });
    expect(screen.getAllByRole('button', { name: '展开或收起定位点 1：走廊背景' })[0].getAttribute('aria-expanded')).toBe('true');
    const nameInput = screen.getByRole('textbox', { name: '定位点名称' }) as HTMLInputElement;
    expect(nameInput.value).toBe('走廊背景');
    fireEvent.change(nameInput, { target: { value: '旧走廊改名' } });
    expect(screen.getByRole('button', { name: '画布定位点 旧走廊改名' })).toBeTruthy();

    // 旧草稿场景锚点仍可正常删除
    fireEvent.click(screen.getByRole('button', { name: '删除定位点 1：旧走廊改名' }));
    expect(stage.querySelector('button[data-anchor-kind="scene"]')).toBeNull();
    expect(screen.queryByRole('button', { name: '画布定位点 旧走廊改名' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: '定位点名称' })).toBeNull();
  });

  it('keeps canvas selection when closing the font library with Escape, including while renaming a custom font', async () => {
    vi.spyOn(comicFonts, 'fetchComicFontsStatus').mockResolvedValue({
      fonts: comicFonts.FALLBACK_BUILTIN_FONTS,
      customFonts: [{
        id: 'custom-font-1',
        name: '我的漫画体',
        family: 'ComicCustomFont1',
        format: 'ttf',
        sizeBytes: 1024,
        url: 'blob:custom-font-1',
      }],
      serverReachable: false,
    });
    renderStudio();
    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 500, bottom: 700, width: 500, height: 700, toJSON: () => ({}),
    });
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    fireEvent.click(within(rail).getByRole('button', { name: '添加文字' }));
    fireEvent(stage, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 220, clientY: 260 }));
    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    expect(within(inspectorAside).getByRole('textbox', { name: '文字内容' })).toBeTruthy();

    fireEvent.click(within(inspectorAside).getByRole('button', { name: '管理字体' }));
    const fontDialog = screen.getByRole('dialog', { name: '字体库' });
    const renameButton = await within(fontDialog).findByRole('button', { name: '重命名字体 我的漫画体' });
    fireEvent.click(renameButton);
    const renameInput = within(fontDialog).getByRole('textbox', { name: '重命名字体' });
    // 重命名中按 Esc：只取消重命名，不关弹窗、不穿透取消画布选中态
    fireEvent.keyDown(renameInput, { key: 'Escape' });
    expect(within(fontDialog).queryByRole('textbox', { name: '重命名字体' })).toBeNull();
    expect(screen.getByRole('dialog', { name: '字体库' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('textbox', { name: '文字内容' })).toBeTruthy();

    // 再次按 Esc 关闭弹窗，同样不穿透取消画布选中态
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '字体库' })).toBeNull();
    expect(within(inspectorAside).getByRole('textbox', { name: '文字内容' })).toBeTruthy();
  });

  it('AI 出气泡模式下历史手工气泡被忽略且保留转换入口，可选仅忽略后再逐条转换', async () => {
    renderStudio();
    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 500, bottom: 700, width: 500, height: 700, toJSON: () => ({}),
    });

    // 先在后期加气泡模式下创建一枚历史矢量气泡并写入台词
    fireEvent.click(screen.getByRole('button', { name: '添加气泡' }));
    fireEvent(stage, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 120, clientY: 120 }));
    expect(screen.getByText('当前对白气泡')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: '气泡台词' }), { target: { value: '是啊。吃什么' } });
    // 横排可折行，竖排可分列，检查画布呈现的完整台词。
    expect(stage.textContent).toContain('是啊。吃什么');

    // 切到 AI 出气泡前先激活气泡工具，切换后自动复位为选择工具
    fireEvent.click(screen.getByRole('button', { name: '添加气泡' }));
    fireEvent.click(screen.getByRole('tab', { name: /^设定/ }));
    fireEvent.click(within(screen.getByRole('group', { name: '气泡方式' })).getByRole('button', { name: 'AI 出气泡' }));

    // 切换时提示历史手工气泡会被忽略，可选择仅忽略
    const switchDialog = screen.getByRole('alertdialog');
    expect(within(switchDialog).getByText('切换到 AI 出气泡')).toBeTruthy();
    expect(within(switchDialog).getByText(/有 1 个手工气泡会被忽略/)).toBeTruthy();
    fireEvent.click(within(switchDialog).getByRole('button', { name: '仅忽略' }));

    // 等待模式切换和工具复位都生效，再检查后续快捷键。
    const rail = screen.getByRole('toolbar', { name: '漫画画布工具' });
    await waitFor(() => {
      expect(stage.textContent).not.toContain('是啊。吃什么');
      expect(within(rail).getByRole('button', { name: '选择与移动' }).getAttribute('aria-pressed')).toBe('true');
    });
    expect(screen.queryByText('当前对白气泡')).toBeNull();
    expect(screen.queryByRole('toolbar', { name: '气泡快捷编辑条' })).toBeNull();

    const bubbleBtn = within(rail).getByRole('button', { name: '添加气泡' }) as HTMLButtonElement;
    expect(bubbleBtn.disabled).toBe(true);
    expect(bubbleBtn.getAttribute('aria-disabled')).toBe('true');
    expect(bubbleBtn.getAttribute('title')).toBe('当前为 AI 出气泡模式，后期请使用文字或涂抹遮字');
    expect(bubbleBtn.getAttribute('aria-pressed')).toBe('false');
    // 快捷键 B 在 AI 出气泡模式下不激活气泡工具
    fireEvent.keyDown(window, { key: 'b' });
    expect(bubbleBtn.getAttribute('aria-pressed')).toBe('false');
    expect(within(rail).getByRole('button', { name: '选择与移动' }).getAttribute('aria-pressed')).toBe('true');

    // 画布右键菜单不再显示「添加气泡」
    fireEvent.contextMenu(stage, { clientX: 4, clientY: 4 });
    const menu = screen.getByRole('menu', { name: '画布快捷菜单' });
    expect(within(menu).queryByRole('menuitem', { name: '添加气泡' })).toBeNull();
    fireEvent.click(within(menu).getByRole('menuitem', { name: '适应屏幕' }));

    // 后期页列表保留被忽略的手工气泡：淡化标识 + 转为气泡定位 + 删除，不进入气泡属性编辑区
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    expect(within(inspectorAside).getByText('AI 出气泡模式忽略')).toBeTruthy();
    expect(within(inspectorAside).queryByText('当前对白气泡')).toBeNull();
    expect(within(inspectorAside).queryByRole('textbox', { name: '气泡台词' })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '爆裂吼叫' })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '自定义气泡图' })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '复制气泡' })).toBeNull();
    expect(within(inspectorAside).getAllByRole('button', { name: '删除气泡' }).length).toBeGreaterThan(0);
    expect(within(inspectorAside).getByRole('button', { name: '转为气泡定位' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '全部转为气泡定位' })).toBeTruthy();

    // 去字遮字、文字工具与字体库保持可用
    const maskBtn = within(inspectorAside).getByRole('button', { name: '去字遮字' }) as HTMLButtonElement;
    expect(maskBtn.disabled).toBe(false);
    fireEvent.click(maskBtn);
    expect(maskBtn.getAttribute('aria-pressed')).toBe('true');
    const textBtn = within(rail).getByRole('button', { name: '添加文字' }) as HTMLButtonElement;
    expect(textBtn.disabled).toBe(false);
    fireEvent.click(textBtn);
    fireEvent(stage, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 220, clientY: 260 }));
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '管理字体' }));
    const fontDialog = screen.getByRole('dialog', { name: '字体库' });
    expect(fontDialog.className).toContain('operation-dialog');
    expect(within(fontDialog).getByRole('button', { name: '导入本机字体' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '字体库' })).toBeNull();

    // 转为气泡定位：台词带入画格定位点，手工气泡保留为已转状态
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '转为气泡定位' }));
    expect(within(inspectorAside).getByText('已转为气泡定位')).toBeTruthy();
    expect(within(inspectorAside).queryByRole('button', { name: '转为气泡定位' })).toBeNull();
    const pageInfo = await executeAgentCommand('read_comic_page', {}, true) as {
      panels: Array<{ id: string }>;
      bubbles: Array<{ text: string; convertedAnchorId?: string }>;
    };
    expect(pageInfo.bubbles).toHaveLength(1);
    expect(pageInfo.bubbles[0].convertedAnchorId).toBeTruthy();
    let bubbleAnchor: { kind: string; bubbleText?: string; x: number; y: number } | undefined;
    for (const panel of pageInfo.panels) {
      const anchorInfo = await executeAgentCommand('list_comic_anchors', { panelId: panel.id }, true) as {
        anchors: Array<{ kind: string; bubbleText?: string; x: number; y: number }>;
      };
      bubbleAnchor = anchorInfo.anchors.find(anchor => anchor.kind === 'bubble');
      if (bubbleAnchor) break;
    }
    expect(bubbleAnchor?.bubbleText).toBe('是啊。吃什么');
    expect(bubbleAnchor!.x).toBeGreaterThanOrEqual(0.15);
    expect(bubbleAnchor!.x).toBeLessThanOrEqual(0.85);
    expect(bubbleAnchor!.y).toBeGreaterThanOrEqual(0.15);
    expect(bubbleAnchor!.y).toBeLessThanOrEqual(0.35);

    // 切回后期加气泡：手工气泡恢复显示，气泡定位点按后期模式忽略
    fireEvent.click(screen.getByRole('tab', { name: /^设定/ }));
    fireEvent.click(within(screen.getByRole('group', { name: '气泡方式' })).getByRole('button', { name: '后期加气泡' }));
    expect(stage.textContent).toContain('是啊。吃什么');
    expect(stage.querySelectorAll('button[data-anchor-kind="bubble"]')).toHaveLength(0);
  });

  it('切换到 AI 出气泡时可在提示中把历史手工气泡全部转为气泡定位', async () => {
    renderStudio();
    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 500, bottom: 700, width: 500, height: 700, toJSON: () => ({}),
    });
    fireEvent.click(screen.getByRole('button', { name: '添加气泡' }));
    fireEvent(stage, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 140, clientY: 140 }));
    fireEvent.change(screen.getByRole('textbox', { name: '气泡台词' }), { target: { value: '第一句' } });
    fireEvent.click(screen.getByRole('tab', { name: /^设定/ }));
    fireEvent.click(within(screen.getByRole('group', { name: '气泡方式' })).getByRole('button', { name: 'AI 出气泡' }));
    const switchDialog = screen.getByRole('alertdialog');
    fireEvent.click(within(switchDialog).getByRole('button', { name: '全部转为气泡定位' }));
    await waitFor(async () => {
      const pendingInfo = await executeAgentCommand('read_comic_page', {}, true) as { dialogueMode: string };
      expect(pendingInfo.dialogueMode).toBe('ai-bubble');
    });
    const pageInfo = await executeAgentCommand('read_comic_page', {}, true) as {
      dialogueMode: string;
      panels: Array<{ id: string }>;
      bubbles: Array<{ convertedAnchorId?: string }>;
    };
    expect(pageInfo.dialogueMode).toBe('ai-bubble');
    expect(pageInfo.bubbles[0].convertedAnchorId).toBeTruthy();
    let bubbleAnchor: { kind: string; bubbleText?: string } | undefined;
    for (const panel of pageInfo.panels) {
      const anchorInfo = await executeAgentCommand('list_comic_anchors', { panelId: panel.id }, true) as {
        anchors: Array<{ kind: string; bubbleText?: string }>;
      };
      bubbleAnchor = anchorInfo.anchors.find(anchor => anchor.kind === 'bubble');
      if (bubbleAnchor) break;
    }
    expect(bubbleAnchor?.bubbleText).toBe('第一句');
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    expect(within(inspectorAside).getByText('已转为气泡定位')).toBeTruthy();
    expect(within(inspectorAside).queryByRole('button', { name: '转为气泡定位' })).toBeNull();
    expect(within(inspectorAside).queryByRole('button', { name: '全部转为气泡定位' })).toBeNull();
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

    // 正面词默认折叠，摘要行直接展示非画风词警示徽标；点击展开后才呈现提示词框
    const positiveToggle = screen.getByRole('button', { name: /^正面词/ });
    expect(positiveToggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(positiveToggle).getByTitle('含 3 项非画风词')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: '全页公共画风提示词' })).toBeNull();
    fireEvent.click(positiveToggle);
    expect(positiveToggle.getAttribute('aria-expanded')).toBe('true');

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

    const expandRow = (index: number, label: string) =>
      screen.getAllByRole('button', { name: `展开或收起定位点 ${index}：${label}` })[0];
    const expand1 = await waitFor(() => expandRow(1, '主角甲'));
    const expand2 = expandRow(2, '女主乙');
    expect(expand2.getAttribute('aria-expanded')).toBe('true');
    expect(expand1.getAttribute('aria-expanded')).toBe('false');
    expect((screen.getByRole('textbox', { name: '定位点名称' }) as HTMLInputElement).value).toBe('女主乙');

    // 手风琴行内展开与收起会同步画布/全局选中，而不打开额外舞台
    const initialAnchors = await executeAgentCommand('list_comic_anchors', {}, true) as {
      anchors: Array<{ index: number; id: string; label: string; selected: boolean }>;
    };
    const readSelection = async () => (await executeAgentCommand('read_comic_page', {}, true) as {
      selection: { kind: string; panelId?: string; id: string } | null;
    }).selection;
    expect(await readSelection()).toMatchObject({ kind: 'panel-anchor', id: initialAnchors.anchors[1].id });

    fireEvent.click(expand1);
    expect(expand1.getAttribute('aria-expanded')).toBe('true');
    expect(expand2.getAttribute('aria-expanded')).toBe('false');
    expect((screen.getByRole('textbox', { name: '定位点名称' }) as HTMLInputElement).value).toBe('主角甲');
    await waitFor(async () => {
      expect(await readSelection()).toMatchObject({ kind: 'panel-anchor', id: initialAnchors.anchors[0].id });
    });

    await executeAgentCommand('update_comic_anchor', { index: 2, prompt: '1girl, silver hair, smiling' }, false);
    const listed = await executeAgentCommand('list_comic_anchors', {}, true) as { anchors: Array<{ index: number; label: string; prompt: string; selected: boolean }> };
    expect(listed.anchors).toHaveLength(2);
    expect(listed.anchors[1]).toMatchObject({ index: 2, label: '女主乙', prompt: '1girl, silver hair, smiling', selected: true });
    await waitFor(() => {
      expect(expandRow(2, '女主乙').getAttribute('aria-expanded')).toBe('true');
    });

    // 废弃的旧 AI 整页命令不再挂载；统一画布编排命令由 apply_comic_storyboard 承接
    const removedCommands = getAgentCommands().map(cmd => cmd.name);
    expect(removedCommands).not.toContain('plan_comic_storyboard');
    expect(removedCommands).not.toContain('generate_and_letter_comic');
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
    expect(byName.get('generate_comic_page')?.readOnly).toBe(false);
    for (const commandName of [
      'list_comic_cast',
      'update_comic_cast',
      'add_comic_page',
      'duplicate_comic_page',
      'reorder_comic_pages',
      'delete_comic_page',
    ]) {
      expect(byName.has(commandName)).toBe(true);
    }
    expect(byName.get('list_comic_cast')?.readOnly).toBe(true);
    expect(byName.has('apply_comic_cast_references')).toBe(false);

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

    // 5. 状态摘要保持手动单画布分镜，模板应用后可继续读取当前格
    const finalState = await executeAgentCommand('get_comic_studio_state', {}, true) as {
      creationMode: string;
      panels: { count: number };
      templates: { customCount: number };
    };
    expect(finalState.creationMode).toBe('manual');
    expect(finalState.panels.count).toBe(appliedCustom.panelCount);
    expect(finalState.templates.customCount).toBe(1);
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
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    fireEvent.click(screen.getByRole('button', { name: '添加角色定位' }));
    fireEvent.click(screen.getByRole('button', { name: '直接新建角色定位' }));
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
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    fireEvent.click(screen.getByRole('button', { name: '添加角色定位' }));
    fireEvent.click(screen.getByRole('button', { name: '直接新建角色定位' }));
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
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    fireEvent.click(screen.getByRole('button', { name: '添加角色定位' }));
    fireEvent.click(screen.getByRole('button', { name: '直接新建角色定位' }));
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

  it('AI 自由排版下分镜格菜单与画布右键菜单隐藏只对硬锁框生效的边框与底色项', async () => {
    const page = createInitialComicDraft();
    page.aiPage = { ...page.aiPage!, layoutLockMode: 'txt2img' };
    await renderWithDraftPage(page, 'book-free-panel-menu');

    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    fireEvent.click(screen.getByRole('button', { name: '分镜格更多操作' }));
    expect(screen.getByRole('slider', { name: '画格旋转角度' })).toBeTruthy();
    expect(screen.queryByRole('slider', { name: '画格边框粗细' })).toBeNull();
    expect(screen.queryByLabelText('画格边框颜色')).toBeNull();
    expect(screen.queryByLabelText('画格背景底色')).toBeNull();
    expect(screen.queryByRole('button', { name: '无边框' })).toBeNull();
    // 自由排版仍生效的叠框、图层置顶/置底与删除保留
    expect(screen.getByRole('button', { name: '叠框' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '图层置顶' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '图层置底' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '删除' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '分镜格更多操作' }));

    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    fireEvent.contextMenu(stage, { clientX: 8, clientY: 8 });
    const menu = screen.getByRole('menu', { name: '画布快捷菜单' });
    expect(within(menu).queryByRole('menuitem', { name: '无边框' })).toBeNull();
    expect(within(menu).getByRole('menuitem', { name: '叠框' })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: '删除分镜格' })).toBeTruthy();
    fireEvent.click(within(menu).getByRole('menuitem', { name: '适应屏幕' }));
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

    // 向右拖宽并写入本地偏好
    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 360 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 460 }));
    fireEvent(window, new MouseEvent('pointerup'));
    expect(pane.style.width).toBe('460px');
    expect(localStorage.getItem('nai_comic_inspector_width')).toBe('460');

    // 向左拖过窄时钳制在最小宽度 300px
    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 460 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 100 }));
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

    expect(within(header).queryByRole('group', { name: '气泡方式' })).toBeNull();
    const bubbleGroup = screen.getByRole('group', { name: '气泡方式' });
    expect(within(bubbleGroup).getByRole('button', { name: '后期加气泡' })).toBeTruthy();
    expect(within(bubbleGroup).getByRole('button', { name: 'AI 出气泡' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: '创作模式' })).toBeNull();
  });

  it('手机在后期选择文字后直接回到画布，再开工作台仍在后期', () => {
    const width = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    try {
      renderStudio();
      const rail = within(screen.getByRole('toolbar', { name: '漫画画布工具' }));
      fireEvent.click(rail.getByRole('button', { name: '编辑' }));
      const sheet = within(screen.getByRole('dialog', { name: '编辑' }));
      fireEvent.click(sheet.getByRole('tab', { name: /^后期/ }));
      fireEvent.click(sheet.getByRole('button', { name: '文字' }));
      expect(screen.queryByRole('dialog', { name: '编辑' })).toBeNull();
      expect(rail.getByRole('button', { name: '添加文字' }).getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(rail.getByRole('button', { name: '编辑' }));
      expect(screen.getByRole('tab', { name: /^后期/ }).getAttribute('aria-selected')).toBe('true');
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    }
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
      for (const label of ['收起漫画页条', '展开漫画页条', '收起属性面板', '展开属性面板']) {
        expect(within(header).queryByRole('button', { name: label })).toBeNull();
      }
      // 作品与页码面包屑仍可在移动端打开页面弹层
      fireEvent.click(within(header).getByRole('button', { name: '切换页面与作品' }));
      expect(screen.getByRole('dialog', { name: '页面与作品' })).toBeTruthy();
      // 底部悬浮胶囊的「编辑」按钮打开底部工作台
      fireEvent.click(within(rail).getByRole('button', { name: '编辑' }));
      expect(screen.getByRole('dialog', { name: '编辑' })).toBeTruthy();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
    }
  });

  it('keeps standalone texts duplicable from the layers tab with slight offset, layerStack sync and undo', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({ ok: true, book, syncedToServer: true }));
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    const readPage = async () => await executeAgentCommand('read_comic_page', {}, true) as {
      pageId: string;
      texts: Array<{ id: string; x: number; y: number; text: string }>;
      selection: { kind: string; id: string } | null;
    };
    const { pageId } = await readPage();
    await executeAgentCommand('apply_comic_layout', {
      pageId,
      items: [{ kind: 'text', x: 0.2, y: 0.2, text: '标题' }],
    }, false);
    const textRows = () => Array.from(inspectorAside.querySelectorAll<HTMLElement>('[data-overlay-kind="text"]'));
    expect(textRows()).toHaveLength(1);

    // 选中独立文字后点击「复制文字」：轻微错位并自动选中副本，图层栈同步新增节点
    fireEvent.click(within(textRows()[0]).getByRole('button', { name: '标题' }));
    expect(screen.getByText('独立文字')).toBeTruthy();
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '复制文字' }));
    expect(textRows()).toHaveLength(2);
    const afterCopy = await readPage();
    expect(afterCopy.texts).toHaveLength(2);
    const sourceText = afterCopy.texts.find(item => item.text === '标题')!;
    const copiedText = afterCopy.texts.find(item => item.id !== sourceText.id)!;
    expect(copiedText).toMatchObject({ text: '标题' });
    expect(copiedText.x).toBeCloseTo(Math.min(0.95, sourceText.x + 0.03), 5);
    expect(copiedText.y).toBeCloseTo(Math.min(0.95, sourceText.y + 0.03), 5);
    expect(afterCopy.selection).toMatchObject({ kind: 'text', id: copiedText.id });
    expect((screen.getByRole('textbox', { name: '文字内容' }) as HTMLTextAreaElement).value).toBe('标题');

    // 撤销一步同时回退文字、图层栈与选中态
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect(textRows()).toHaveLength(1);
    expect((await readPage()).texts).toHaveLength(1);
  });

  it('keeps the third inspector tab named 后期 and reorders overlay layers with undo history', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({ ok: true, book, syncedToServer: true }));
    renderStudio();
    const layersTab = screen.getByRole('tab', { name: /^后期/ });
    expect(layersTab.textContent).toBe('后期');
    fireEvent.click(layersTab);
    expect(layersTab.getAttribute('aria-selected')).toBe('true');

    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    expect(within(inspectorAside).getByRole('button', { name: '去字遮字' })).toBeTruthy();
    for (const label of ['添加气泡', '添加文字', '添加贴纸', '添加图片']) {
      expect(within(inspectorAside).queryByRole('button', { name: label })).toBeNull();
    }

    // 通过 AI 嵌字命令先加文字、再加气泡（后加者位于顶层）：列表按真实 z-order（顶层在上）排列
    const { pageId } = await executeAgentCommand('read_comic_page', {}, true) as { pageId: string };
    await executeAgentCommand('apply_comic_layout', {
      pageId,
      items: [{ kind: 'text', x: 0.2, y: 0.2, text: '标题' }],
    }, false);
    await executeAgentCommand('apply_comic_layout', {
      pageId,
      items: [{ kind: 'bubble', x: 0.6, y: 0.5, text: '对白' }],
    }, false);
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

    // 底层文字上移一层：与相邻气泡节点交换真实 layerStack 顺序并写入撤销历史
    fireEvent.click(within(rows()[1]).getByRole('button', { name: '上移一层' }));
    expect(readOverlayOrder()).toEqual(['text', 'bubble']);
    await waitFor(() => expect(readStackOrder()).toEqual(['bubble', 'text']));

    // 撤销恢复原始前后遮挡顺序
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: '撤销' }));
    expect(readOverlayOrder()).toEqual(['bubble', 'text']);
    await waitFor(() => expect(readStackOrder()).toEqual(['text', 'bubble']));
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

  it('按框线出图禁用画风参考，自由排版允许选择', () => {
    renderStudio();
    const reference = () => screen.getByRole('button', { name: '选择精准参考' }) as HTMLButtonElement;
    expect(reference().disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'AI 自由排版' }));
    expect(reference().disabled).toBe(false);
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

  it('keeps the page strip and inspector permanently visible without panel toggles in the toolbar', () => {
    renderStudio();
    const breadcrumb = screen.getByRole('button', { name: '切换页面与作品' });
    const toolbar = breadcrumb.closest('header') as HTMLElement;
    const strip = screen.getByLabelText('作品组漫画列表');

    // 顶栏不再提供左右面板折叠按钮，左右面板默认常驻可见
    for (const label of ['收起漫画页条', '展开漫画页条', '收起属性面板', '展开属性面板']) {
      expect(within(toolbar).queryByRole('button', { name: label })).toBeNull();
    }
    expect(screen.getByRole('tablist', { name: '漫画创作步骤' })).toBeTruthy();

    // 页条标题行只保留新建/样式/导入三个图标入口
    expect(within(strip).getByRole('button', { name: '新建页' })).toBeTruthy();
    expect(within(strip).getByRole('button', { name: '选择新建页样式' })).toBeTruthy();
    expect(within(strip).getByRole('button', { name: '导入插页' })).toBeTruthy();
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

    // 保持折叠套用带角色词的风格串：告警徽章直接显示在摘要行，不强制展开正面词
    fireEvent.click(screen.getByRole('button', { name: '选择风格串' }));
    fireEvent.click(screen.getByRole('button', { name: /带人物混写画风/ }));
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('false');
    expect(within(positiveToggle()).getByTitle('含 3 项非画风词')).toBeTruthy();
    expect(positiveToggle().textContent).toContain('5 词');

    // 点击摘要行即可展开提示词框，并直接进行标红词挑刺
    fireEvent.click(positiveToggle());
    expect(positiveToggle().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('combobox', { name: '全页公共画风提示词' })).toBeTruthy();
    expect(within(screen.getByRole('button', { name: '选中疑似待删词' })).getByText('3')).toBeTruthy();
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

  it('模板保护已写分镜，取消不写入，替换可撤销，副本不覆盖原稿', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: '分镜' }));
    if (!screen.queryByLabelText('本格画面描述')) fireEvent.click(screen.getByRole('button', { name: '新建分镜格' }));
    const input = () => screen.getByLabelText('本格画面描述') as HTMLTextAreaElement;
    fireEvent.change(input(), { target: { value: 'silver moon' } });
    const open = () => {
      fireEvent.click(screen.getByRole('button', { name: '分镜模板' }));
      fireEvent.click(screen.getByRole('button', { name: '套用模板 六格叙事' }));
      return within(screen.getByRole('alertdialog', { name: '更换分镜模板' }));
    };
    fireEvent.click(open().getByRole('button', { name: '取消' }));
    expect(input().value).toBe('silver moon');
    fireEvent.click(open().getByRole('button', { name: '替换本页' }));
    await screen.findByRole('button', { name: '切换到第 6 格' });
    fireEvent.click(screen.getByRole('button', { name: '撤销' }));
    expect(input().value).toBe('silver moon');
    fireEvent.click(open().getByRole('button', { name: '在副本应用' }));
    await screen.findByRole('button', { name: '切换到第 6 格' });
    expect(screen.getByText('2/2')).toBeTruthy();
    expect(input().value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '切换到 P01' }));
    await waitFor(() => expect(input().value).toBe('silver moon'));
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
    for (const label of ['上下出血斜切四格', '满页出血叠框', '单侧出血与无框格']) {
      expect(within(popover).getByRole('button', { name: `套用模板 ${label}` })).toBeTruthy();
    }
    expect(cards[0].getAttribute('aria-label')).toBe('套用模板 经典 4 格（1-2-1）');
    expect(within(popover).getByText('经典 4 格（1-2-1）')).toBeTruthy();
    expect(within(popover).getByText('右侧主镜头')).toBeTruthy();
    expect(within(popover).getByText('832×1216')).toBeTruthy();

    fireEvent.click(within(popover).getByRole('button', { name: '模板管理' }));
    expect(screen.queryByRole('dialog', { name: '分镜模板' })).toBeNull();
    const manager = screen.getByRole('dialog', { name: '分镜模板管理' });
    expect(within(manager).getByPlaceholderText('搜索模板…')).toBeTruthy();
    expect(within(manager).getByRole('button', { name: '全部' })).toBeTruthy();
    expect(within(manager).getByRole('button', { name: '自定义 (0)' })).toBeTruthy();
    fireEvent.click(within(manager).getByRole('button', { name: /^内置 / }));
    expect(within(manager).getAllByRole('button', { name: /^套用模板 / })).toHaveLength(cards.length);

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

  it('多格页面默认选中第 1 格并在清空画布选择后回退展示格；单满页格自动指向唯一格，0 格显示空态', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    expect(screen.queryByText('请点选画格或顶部格号条')).toBeNull();
    expect(screen.getByRole('button', { name: '切换到第 1 格' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '整页底图' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '分镜格更多操作' })).toBeTruthy();

    // 选中第 2 格后按 Esc 清空画布选框，工作台仍回退展示上一格，不出现空白态
    fireEvent.click(screen.getByRole('button', { name: '切换到第 2 格' }));
    expect(screen.getByRole('button', { name: '切换到第 2 格' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByRole('combobox', { name: '本格画面描述' }), { target: { value: '第二格画面描述' } });
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(async () => {
      const info = await executeAgentCommand('get_comic_studio_state', {}, true) as { selection: unknown };
      expect(info.selection).toBeNull();
    });
    expect(screen.queryByText('请点选画格或顶部格号条')).toBeNull();
    expect(screen.getByRole('button', { name: '切换到第 2 格' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('combobox', { name: '本格画面描述' }) as HTMLTextAreaElement).value).toBe('第二格画面描述');
    cleanup();

    saveComicDraft(createInitialComicDraft('single-splash'));
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    const singleIndex = screen.getByRole('button', { name: '切换到第 1 格' });
    expect(singleIndex.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('第 1 格')).toBeNull();
    expect(screen.getByRole('button', { name: '整页底图' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '分镜格更多操作' })).toBeTruthy();
    cleanup();

    saveComicDraft(createInitialComicDraft('classic-4-121', { newPageLayout: 'blank' }));
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    expect(screen.getByText('当前页面还没有分镜格')).toBeTruthy();
    expect(screen.getByRole('button', { name: '新建分镜格' })).toBeTruthy();
    expect(screen.queryByText('请点选画格或顶部格号条')).toBeNull();
  });

  it('切页保持当前页签并默认选中目标页首格；删除定位点所属分镜格时改选剩余首格', () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    fireEvent.click(within(screen.getByLabelText('作品组漫画列表')).getByRole('button', { name: '新建页' }));
    expect(screen.getByRole('tab', { name: /^后期/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    expect(screen.getByRole('button', { name: '切换到第 1 格' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '整页底图' })).toBeTruthy();
    expect(screen.queryByText('请点选画格或顶部格号条')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '添加角色定位' }));
    fireEvent.click(screen.getByRole('button', { name: '直接新建角色定位' }));
    expect(screen.getAllByRole('button', { name: /展开或收起定位点 1：/ })[0]).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '分镜格更多操作' }));
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    expect(screen.queryByRole('button', { name: /展开或收起定位点/ })).toBeNull();
    expect(screen.getByRole('button', { name: '切换到第 1 格' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '整页底图' })).toBeTruthy();
  });

  it('底部生成栏只有单颗实验室主按钮，随选中格切换生成/重新生成且无批量或步骤引导', () => {
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    expect(screen.queryByRole('button', { name: /下一步|回到分镜/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /生成第 \d+ 格/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /生成剩余|全部重新生成/ })).toBeNull();
    expect(screen.queryByText(/状态摘要|步骤引导/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    let generateButton = screen.getByRole('button', { name: '生成整页' }) as HTMLButtonElement;
    expect(generateButton.disabled).toBe(true);
    expect(generateButton.title).toBe('请先填写全页画风或分镜描述');
    fireEvent.change(screen.getByRole('combobox', { name: '本格画面描述' }), { target: { value: '1girl, rain' } });
    generateButton = screen.getByRole('button', { name: '生成整页' }) as HTMLButtonElement;
    expect(generateButton.disabled).toBe(false);
    cleanup();

    const withImage = createInitialComicDraft();
    withImage.aiPage.generatedPageImage = {
      url: 'https://example.test/full-page.png',
      width: 832,
      height: 1216,
    };
    saveComicDraft(withImage);
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    expect(screen.getByRole('button', { name: '重新生成整页' })).toBeTruthy();
    expect((screen.getByRole('button', { name: '重绘第 1 格' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '切换到第 2 格' }));
    expect(screen.queryByRole('button', { name: '重绘第 1 格' })).toBeNull();
    expect((screen.getByRole('button', { name: '重绘第 2 格' }) as HTMLButtonElement).disabled).toBe(false);
  });

  const comicStage = () => {
    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 500, 700));
    return stage;
  };

  const clickPaper = (stage: HTMLElement, clientX: number, clientY: number) => {
    for (const type of ['pointerdown', 'pointerup']) {
      fireEvent(stage, new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY }));
    }
  };

  it('默认右起四格按阅读顺序创建，单击只选中，不换号、不记为编辑', async () => {
    await renderWithDraftPage(createInitialComicDraft());
    const before = getComicAgentSnapshot()!;
    expect(before.explicitPanelId).toBeUndefined();
    clickPaper(comicStage(), 370, 350);
    const after = getComicAgentSnapshot()!;
    expect(after.panels).toEqual(before.panels);
    expect(after.explicitPanelId).toBe(before.panels[1].id);
    expect(after.selection).toMatchObject({ kind: 'panel', id: before.panels[1].id });
    expect((screen.getByRole('button', { name: '撤销' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([false, true])('只从整页底图菜单换图，画格菜单不会替换底图（已有底图 %s）', async hasImage => {
    const page = createInitialComicDraft();
    if (hasImage) page.aiPage.generatedPageImage = { url: '/assets/base.png', width: page.width, height: page.height };
    await renderWithDraftPage(page);
    fireEvent.contextMenu(comicStage(), { clientX: 370, clientY: 350 });
    const menu = screen.getByRole('menu', { name: '画布快捷菜单' });
    expect(within(menu).queryByText(/填入该格/)).toBeNull();
    expect(getComicAgentSnapshot()?.hasPageImage).toBe(hasImage);
    expect(Boolean(screen.queryByRole('button', { name: '重绘第 2 格' }))).toBe(hasImage);
  });

  const letteringPlacement = { x: 0.35, y: 0.094, width: 0.2, height: 0.16, cx: 0.45, cy: 0.174, writingMode: 'vertical' as const, fontSize: 20 };
  const readLetters = async () => await executeAgentCommand('read_comic_page', {}, true) as Pick<ComicPageDraft, 'bubbles' | 'texts'>;

  it('新放的气泡和首次输入一起撤销，重做可恢复中文原文', async () => {
    await renderWithDraftPage(createInitialComicDraft());
    fireEvent.click(screen.getByRole('button', { name: '添加气泡' }));
    clickPaper(comicStage(), 210, 130);
    const editor = screen.getByRole('textbox', { name: '原地编辑文字' });
    expect(document.activeElement).toBe(editor);
    expect((await readLetters()).bubbles[0].text).toBe('');
    fireEvent.change(editor, { target: { value: '月亮呢？' } });
    fireEvent.blur(editor);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect((await readLetters()).bubbles).toHaveLength(0);
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect((await readLetters()).bubbles.map(b => b.text)).toEqual(['月亮呢？']);
  });

  it('点洗闭合气泡后复用本格台词，改字与修图一次撤销', async () => {
    const page = createInitialComicDraft();
    page.aiPage.generatedPageImage = { url: '/assets/base.png', width: page.width, height: page.height };
    page.dialogueMode = 'ai-bubble';
    page.panels[0].anchors = [makeLegacyAnchor({ id: 'say', kind: 'bubble', label: '对白', bubbleText: '月亮是我偷的。' })];
    vi.spyOn(bubbleCleaner, 'cleanComicBubbleAtPoint').mockResolvedValue({
      ok: true, blob: new Blob(['clean'], { type: 'image/png' }), width: page.width, height: page.height, textPlacement: letteringPlacement,
    });
    vi.spyOn(api, 'uploadFile').mockResolvedValue({ url: '/assets/clean.png' } as Awaited<ReturnType<typeof api.uploadFile>>);
    await renderWithDraftPage(page);
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    fireEvent.click(screen.getByRole('button', { name: '去字遮字' }));
    fireEvent.click(screen.getByRole('button', { name: '洗气泡' }));
    const stage = comicStage();
    clickPaper(stage, 225, 122);
    const editor = await screen.findByRole('textbox', { name: '原地编辑文字' }) as HTMLTextAreaElement;
    expect(editor.value).toBe('月亮是我偷的。');
    expect(stage.querySelector('image')?.getAttribute('href')).toBe('/assets/clean.png');
    fireEvent.change(editor, { target: { value: '喵？' } });
    fireEvent.blur(editor);
    expect((await readLetters()).texts[0].text).toBe('喵？');
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(stage.querySelector('image')?.getAttribute('href')).toBe('/assets/base.png');
    expect((await readLetters()).texts).toHaveLength(0);
  });

  it('文字工具命中空泡时自动居中，不改底图；没有命中则保留点击坐标', async () => {
    const page = createInitialComicDraft();
    page.aiPage.generatedPageImage = { url: '/assets/page.png', width: page.width, height: page.height };
    vi.spyOn(bubbleCleaner, 'detectComicEmptyBubbleAtPoint').mockResolvedValueOnce(letteringPlacement).mockResolvedValueOnce(null);
    const upload = vi.spyOn(api, 'uploadFile');
    await renderWithDraftPage(page);
    const stage = comicStage();
    for (const [index, y] of [110, 350].entries()) {
      fireEvent.click(screen.getByRole('button', { name: '添加文字' }));
      clickPaper(stage, 200, y);
      const editor = await screen.findByRole('textbox', { name: '原地编辑文字' });
      fireEvent.change(editor, { target: { value: index ? '风声' : '猫呢？' } });
      fireEvent.blur(editor);
    }
    const { texts } = await readLetters();
    expect(texts[0]).toMatchObject({ x: 0.45, y: 0.174, text: '猫呢？', writingMode: 'vertical', fitBox: { width: 0.2 } });
    expect(texts[1]).toMatchObject({ x: 0.4, y: 0.5, text: '风声' });
    expect(texts[1].fitBox).toBeUndefined();
    expect(upload).not.toHaveBeenCalled();
  });

  it('后期页提供去字遮字纯色涂兜底：纯白/纯黑、粗细滑块、橡皮、清空与快捷键', () => {
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    expect(screen.queryByRole('slider', { name: '笔刷粗细' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '去字遮字' }));
    const sizeSlider = screen.getByRole('slider', { name: '笔刷粗细' }) as HTMLInputElement;
    expect(sizeSlider.value).toBe('20');
    expect(screen.getByRole('button', { name: '纯白' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '纯黑' }));
    expect(screen.getByRole('button', { name: '纯黑' }).getAttribute('aria-pressed')).toBe('true');
    const eyedropper = screen.getByRole('button', { name: '吸管取色' });
    fireEvent.click(eyedropper);
    expect(eyedropper.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '纯白' }));
    fireEvent.change(sizeSlider, { target: { value: '36' } });
    expect(sizeSlider.value).toBe('36');
    fireEvent.keyDown(window, { key: ']' });
    expect((screen.getByRole('slider', { name: '笔刷粗细' }) as HTMLInputElement).value).toBe('38');
    fireEvent.keyDown(window, { key: '[' });
    expect((screen.getByRole('slider', { name: '笔刷粗细' }) as HTMLInputElement).value).toBe('36');
    const eraser = screen.getByRole('button', { name: '橡皮' });
    fireEvent.click(eraser);
    expect(eraser.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '清空遮字笔迹' }));
    expect(screen.getByRole('button', { name: '清空遮字笔迹' })).toBeTruthy();
    // Esc 自动退出涂抹遮字
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('slider', { name: '笔刷粗细' })).toBeNull();
  });

  it('去字遮字展开三档工具：洗气泡自动嵌字开关、智能消 LaMa 状态与下载、纯色涂兜底', async () => {
    const baseStatus: comicInpaintService.ComicInpaintModelStatus = {
      available: true,
      model: 'Carve/LaMa-ONNX',
      label: 'LaMa 智能消除',
      downloaded: false,
      stage: 'missing',
      receivedBytes: 0,
      totalBytes: 208044816,
      busy: false,
      error: null,
    };
    let currentStatus: comicInpaintService.ComicInpaintModelStatus = { ...baseStatus };
    const statusSpy = vi.spyOn(comicInpaintService, 'getComicInpaintStatus').mockImplementation(async () => currentStatus);
    const startSpy = vi.spyOn(comicInpaintService, 'startComicInpaintDownload').mockImplementation(async () => {
      currentStatus = { ...baseStatus, stage: 'downloading', receivedBytes: 104022408, busy: true };
      return currentStatus;
    });
    const pauseSpy = vi.spyOn(comicInpaintService, 'pauseComicInpaintDownload').mockImplementation(async () => {
      currentStatus = { ...baseStatus, stage: 'paused', receivedBytes: 104022408 };
      return currentStatus;
    });
    renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    const inspectorAside = screen.getByRole('tablist', { name: '漫画创作步骤' }).closest('aside') as HTMLElement;
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '去字遮字' }));

    const modeGroup = within(inspectorAside).getByRole('group', { name: '去字方式' });
    expect(within(modeGroup).getByRole('button', { name: '洗气泡' })).toBeTruthy();
    expect(within(modeGroup).getByRole('button', { name: '智能消' })).toBeTruthy();
    expect(within(modeGroup).getByRole('button', { name: '纯色涂' })).toBeTruthy();

    // 默认无整页底图 → 纯色涂兜底，保留白/黑/橡皮/清空与粗细滑块
    expect(within(inspectorAside).getByRole('slider', { name: '笔刷粗细' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '纯白' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '纯黑' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '橡皮' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '清空遮字笔迹' })).toBeTruthy();

    // 洗气泡：含「洗白后自动加文字」开关与无底图提示
    fireEvent.click(within(modeGroup).getByRole('button', { name: '洗气泡' }));
    const autoAddSwitch = within(inspectorAside).getByRole('switch', { name: '洗白后自动加文字' });
    expect(autoAddSwitch.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(autoAddSwitch);
    expect(autoAddSwitch.getAttribute('aria-checked')).toBe('false');
    expect(within(inspectorAside).getByText('需先生成或载入整页底图')).toBeTruthy();

    // 智能消：展示 LaMa 模型状态，支持下载/暂停/继续
    fireEvent.click(within(modeGroup).getByRole('button', { name: '智能消' }));
    await waitFor(() => expect(within(inspectorAside).getByText('LaMa 修复模型')).toBeTruthy());
    expect(statusSpy).toHaveBeenCalled();
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '下载' }));
    await waitFor(() => expect(startSpy).toHaveBeenCalled());
    await waitFor(() => expect(within(inspectorAside).getByRole('button', { name: '暂停' })).toBeTruthy());
    expect(within(inspectorAside).getByRole('progressbar')).toBeTruthy();
    fireEvent.click(within(inspectorAside).getByRole('button', { name: '暂停' }));
    await waitFor(() => expect(pauseSpy).toHaveBeenCalled());
    await waitFor(() => expect(within(inspectorAside).getByRole('button', { name: '继续' })).toBeTruthy());

    // 纯色涂：切回后保留白/黑/橡皮/清空与粗细滑块
    fireEvent.click(within(modeGroup).getByRole('button', { name: '纯色涂' }));
    expect(within(inspectorAside).getByRole('slider', { name: '笔刷粗细' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '纯白' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '纯黑' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '橡皮' })).toBeTruthy();
    expect(within(inspectorAside).getByRole('button', { name: '清空遮字笔迹' })).toBeTruthy();
  });

  it('选中气泡可通过极简自定义气泡图压缩写入 customImageUrl 并支持换图/恢复矢量', async () => {
    const compressSpy = vi.spyOn(comicAssets, 'compressBubbleImageToDataUrl').mockResolvedValue({
      dataUrl: 'data:image/webp;base64,AAAA',
      width: 64,
      height: 64,
    });
    renderStudio();
    fireEvent.click(screen.getByRole('button', { name: '添加气泡' }));
    const stage = screen.getByRole('application', { name: '漫画分镜画布' });
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 500, bottom: 700, width: 500, height: 700, toJSON: () => ({}),
    });
    fireEvent(stage, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 250, clientY: 300 }));
    expect(screen.getByText('当前对白气泡')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '添加贴纸' })).toBeNull();
    const input = document.querySelector('input[aria-label="自定义气泡图"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const file = new File(['xx'], 'bubble.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(compressSpy).toHaveBeenCalledWith(file, 512));
    await waitFor(() => expect(screen.getByRole('button', { name: '换图' })).toBeTruthy());
    expect(screen.getByRole('button', { name: '恢复矢量' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '水平翻转' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '垂直翻转' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '恢复矢量' }));
    expect(screen.getByRole('button', { name: '自定义气泡图' })).toBeTruthy();
  });

  it('新建页仅单次落盘防 409 竞态且不继承收费精准参考', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    const savedBooks: ComicBook[] = [];
    const saveSpy = vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => {
      savedBooks.push(book);
      return {
        ok: true,
        book: { ...book, revision: savedBooks.length + 1 },
        syncedToServer: true,
      };
    });

    const seed = createInitialComicDraft();
    seed.globalBasePrompt = 'anime manga style';
    seed.characterReferences = {
      enabled: true,
      slots: [{ assetId: 'ref-1', type: 'style', fidelity: 1, strength: 1 }],
    };
    saveComicDraft(seed);

    renderStudio();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '选择新建页样式' })).toBeTruthy();
    });
    saveSpy.mockClear();
    savedBooks.length = 0;

    fireEvent.click(screen.getByRole('button', { name: '选择新建页样式' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /经典四格/ }));

    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });
    const lastBook = savedBooks[0];
    const createdPage = lastBook.pages[lastBook.pages.length - 1];
    expect(createdPage.globalBasePrompt).toBe('anime manga style');
    expect(createdPage.characterReferences).toBeUndefined();
  });

  it('整页生成后单格重绘再恢复首次原图会切回首图并支持撤销，且切后期隐藏格号角标', async () => {
    localStorage.setItem('nai_api_key', 'test-key');
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({
      ok: true,
      book: { ...book, revision: 1 },
      syncedToServer: true,
    }));
    vi.spyOn(naiRuntime, 'getNaiRuntimeConfig').mockResolvedValue(null as never);
    vi.spyOn(naiKeyPool, 'prepareGenerationWithPool').mockResolvedValue({ pooled: false } as never);
    vi.spyOn(anlasBudget, 'usageForCostEstimate').mockResolvedValue(false);
    vi.spyOn(anlasBudget, 'estimateV45GenerationCost').mockReturnValue(0);
    vi.spyOn(anlasBudget, 'estimateImageEditCost').mockReturnValue(0);
    vi.spyOn(naiChannel, 'getNaiChannelMode').mockReturnValue('subscription' as never);
    vi.spyOn(comicPageEngine, 'planComicPageZones').mockReturnValue({
      zones: [{
        zoneIndex: 0,
        label: '整页',
        rect: { x: 0, y: 0, width: 1, height: 1 },
        resolution: { width: 832, height: 1216 },
        panelIds: [],
        guidePanels: [],
        zoneAnchors: [],
        activeSlotCount: 0,
        mergedGhostBgCount: 0,
        guardLevel: 'ok',
      }],
      overallLevel: 'ok',
      effectiveSplit: 'single',
      autoSplitTriggered: false,
      splitRatio: 0.5,
    } as never);
    vi.spyOn(comicPageEngine, 'resolveComicPageOperation').mockReturnValue({
      operation: 'text-to-image',
      lockConfig: { strength: 0.65, noise: 0 } as never,
    });
    vi.spyOn(comicPageEngine, 'buildComicPageZoneRequest').mockReturnValue({
      operation: 'text-to-image',
      params: { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 20 },
      prompt: '1girl',
      negative: '',
      warnings: [],
    } as never);
    vi.spyOn(comicPageEngine, 'stitchComicZoneImages').mockResolvedValue(new Blob(['x']) as never);
    vi.spyOn(comicLayoutTemplateRenderer, 'renderComicZoneInfillTemplate').mockResolvedValue({
      baseDataUrl: 'data:image/png;base64,AA==',
      maskDataUrl: 'data:image/png;base64,AA==',
      preparedEdit: { image: 'data:image/png;base64,AA==', mask: 'data:image/png;base64,AA==' },
    } as never);
    vi.spyOn(comicInpaintEngine, 'loadImageAsDataUrl').mockResolvedValue({
      dataUrl: 'data:image/png;base64,AA==',
      width: 832,
      height: 1216,
    });
    vi.spyOn(comicInpaintEngine, 'prepareComicPanelInpaintEdit').mockResolvedValue({
      image: 'data:image/png;base64,AA==',
      mask: 'data:image/png;base64,AA==',
    } as never);
    vi.spyOn(naiService, 'buildGenerationJobDescriptor').mockResolvedValue({
      history: { params: { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 20 } },
    } as never);
    vi.spyOn(generationSeries, 'subscribeGenerationSeries').mockReturnValue(() => {});
    const urls = ['https://example.test/first-page.png', 'https://example.test/cat-panel.png'];
    let genCall = 0;
    vi.spyOn(generationSeries, 'beginGenerationSeries').mockImplementation((() => {
      const url = urls[genCall];
      genCall += 1;
      const session = {
        state: 'preparing',
        stopped: false,
        awaiting: undefined,
        lastSavedItem: undefined as unknown,
        progress: { current: 0, total: 1, stopping: false },
      };
      const settle = Promise.resolve().then(() => {
        session.state = 'done';
        session.lastSavedItem = {
          id: `hist-${genCall}`,
          imageUrl: url,
          prompt: '1girl',
          negativePrompt: '',
          params: { width: 832, height: 1216 },
          createdAt: 1,
        };
        return { success: true };
      });
      return { session, settle };
    }) as never);

    const { notify } = renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    expect(document.querySelectorAll('[data-comic-panel-badge]').length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('tab', { name: /^后期/ }));
    expect(document.querySelectorAll('[data-comic-panel-badge]').length).toBe(0);

    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    fireEvent.change(screen.getByRole('combobox', { name: '本格画面描述' }), { target: { value: '1girl, black hair' } });
    fireEvent.click(screen.getByRole('button', { name: '生成整页' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '重新生成整页' })).toBeTruthy();
    });
    const readHref = () => screen.getByRole('application', { name: '漫画分镜画布' }).querySelector('image')?.getAttribute('href') || '';
    expect(readHref()).toBe(urls[0]);

    fireEvent.click(screen.getByRole('button', { name: '切换到第 3 格' }));
    const strength = screen.getByRole('slider', { name: '重绘强度' }) as HTMLInputElement;
    expect(strength.valueAsNumber).toBe(0.88);
    fireEvent.change(strength, { target: { value: '0.73' } });
    fireEvent.click(screen.getByRole('button', { name: '重绘第 3 格' }));
    await waitFor(() => {
      expect(readHref()).toBe(urls[1]);
      expect(comicInpaintEngine.prepareComicPanelInpaintEdit).toHaveBeenCalledWith(expect.objectContaining({ strength: 0.73, baseWidth: 832, baseHeight: 1216 }));
    });
    const compare = screen.getByRole('button', { name: '按住对比' });
    fireEvent.keyDown(compare, { key: ' ' });
    expect(readHref()).toBe(urls[0]);
    fireEvent.keyUp(compare, { key: ' ' });
    expect(readHref()).toBe(urls[1]);
    fireEvent.click(screen.getByRole('button', { name: '撤回本次重绘' }));
    expect(readHref()).toBe(urls[0]);
    expect(screen.queryByRole('button', { name: '按住对比' })).toBeNull();
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(readHref()).toBe(urls[1]);

    fireEvent.click(screen.getByRole('button', { name: '整页底图' }));
    fireEvent.click(screen.getByRole('button', { name: '恢复首次生成原图' }));
    expect(readHref()).toBe(urls[0]);
    expect(notify).toHaveBeenCalledWith('已恢复首次生成的整页原图');

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(readHref()).toBe(urls[1]);
  });

  it('助手工具 edit_comic_panel 在新建页套模板后省略 pageId 可直接改写画面提示词', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({
      ok: true,
      book: { ...book, revision: 1 },
      syncedToServer: true,
    }));

    renderStudio();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '选择新建页样式' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: '选择新建页样式' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /空白画布/ }));

    const tplRes = await executeAgentCommand('apply_comic_template', { templateId: 'two-horizontal' }, false) as {
      ok: boolean;
      pageId: string;
      panelIds: string[];
    };
    expect(tplRes.ok).toBe(true);
    expect(tplRes.panelIds.length).toBeGreaterThanOrEqual(2);

    const editRes = await executeAgentCommand('edit_comic_panel', {
      panelId: tplRes.panelIds[0],
      prompt: 'rainy classroom window',
    }, false) as { pageId: string; panelId: string; updated: string[] };
    expect(editRes.pageId).toBe(tplRes.pageId);
    expect(editRes.panelId).toBe(tplRes.panelIds[0]);
    expect(editRes.updated).toEqual(['prompt']);
  });
  it('暴露统一漫画快照，get_comic_studio_state 与 read_comic_page 返回 V5 模型、对白方式与选中格', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({ ok: true, book, syncedToServer: true }));
    renderStudio();
    const state = await executeAgentCommand('get_comic_studio_state', {}, true) as {
      v5Model: string;
      pageNumber: number;
      pageCount: number;
      selection: unknown;
      panels: { count: number; items: Array<{ id: string }> };
      book: { title: string };
    };
    const page = await executeAgentCommand('read_comic_page', {}, true) as {
      v5Model: string;
      dialogueMode: string;
      bookTitle: string;
      pageId: string;
    };
    expect(state.v5Model).toBe('nai-diffusion-5-full');
    expect(state.pageNumber).toBe(1);
    expect(state.pageCount).toBe(1);
    expect(state.selection).toMatchObject({ kind: 'panel', id: state.panels.items[0].id });
    expect(page.v5Model).toBe('nai-diffusion-5-full');
    expect(page.dialogueMode).toBe('clean-vector');
    expect(page.bookTitle).toBe(state.book.title);
    const snapshot = getComicAgentSnapshot();
    expect(snapshot).toMatchObject({
      v5Model: 'nai-diffusion-5-full',
      dialogueMode: 'clean-vector',
      pageId: page.pageId,
      pageNumber: 1,
      pageCount: 1,
      panelCount: state.panels.count,
      selection: { kind: 'panel', id: state.panels.items[0].id },
    });
    expect(snapshot!.panels).toHaveLength(state.panels.count);
    expect(snapshot!.panels[0]).toMatchObject({ index: 1, hasImage: false, anchorCount: 0 });
    const listener = vi.fn();
    const unsubscribe = subscribeComicAgentSnapshot(listener);
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '切换到第 1 格' }));
    await waitFor(() => expect(getComicAgentSnapshot()?.selection).toMatchObject({ kind: 'panel', id: snapshot!.panels[0].id }));
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    cleanup();
    expect(getComicAgentSnapshot()).toBeNull();
  });

  it('handles page management and cast commands end to end without inheriting paid references', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({
      ok: true,
      book: { ...book, revision: 1 },
      syncedToServer: true,
    }));
    renderStudio();

    const readPage = () => executeAgentCommand('read_comic_page', {}, true) as Promise<{
      bookId: string;
      pageId: string;
      pageNumber: number;
      pageCount: number;
      panels: Array<{ id: string }>;
    }>;
    const initialPage = await readPage();

    const initialCast = await executeAgentCommand('list_comic_cast', {}, true) as {
      bookId: string;
      castMembers: ComicBookCastMember[];
    };
    expect(initialCast.bookId).toBe(initialPage.bookId);
    expect(initialCast.castMembers).toEqual([]);

    const updated = await executeAgentCommand('update_comic_cast', {
      mode: 'replace',
      members: [
        {
          id: 'c1',
          label: '女主',
          prompt: '1girl, silver hair',
          negativePrompt: 'bad hands',
          characterChainId: 'chain-1',
          reference: { assetId: 'asset-1', type: 'character_style', strength: 1, fidelity: 1 },
        },
        {
          id: 'c2',
          label: '男主',
          prompt: '1boy, dark hair',
          reference: { assetId: 'asset-2', type: 'character_style', strength: 1, fidelity: 1 },
        },
        { id: 'c3', label: '配角', prompt: '1other' },
      ],
    }, false) as { ok: boolean; bookId: string; castCount: number; castMembers: ComicBookCastMember[] };
    expect(updated).toMatchObject({ ok: true, bookId: initialPage.bookId, castCount: 3 });
    expect(updated.castMembers.map(member => member.id)).toEqual(['c1', 'c2', 'c3']);

    const upserted = await executeAgentCommand('update_comic_cast', {
      mode: 'upsert',
      members: [{ id: 'c1', prompt: '1girl, silver hair, red scarf' }],
    }, false) as { castMembers: ComicBookCastMember[] };
    expect(upserted.castMembers.find(member => member.id === 'c1')).toMatchObject({
      label: '女主',
      prompt: '1girl, silver hair, red scarf',
      negativePrompt: 'bad hands',
      characterChainId: 'chain-1',
    });

    const logged = await executeAgentCommand('list_comic_cast', {}, true) as {
      castMembers: ComicBookCastMember[];
    };
    expect(logged.castMembers).toHaveLength(3);
    expect(logged.castMembers.every(member => !('reference' in member))).toBe(true);

    // add_comic_anchor 带 castId 自动带入角色词，sourceCharacterId 使用角色链 id
    const anchorRes = await executeAgentCommand('add_comic_anchor', { castId: 'c1', x: 0.5, y: 0.5 }, false) as {
      anchor: ComicAnchor;
    };
    expect(anchorRes.anchor).toMatchObject({
      kind: 'character',
      label: '女主',
      prompt: '1girl, silver hair, red scarf',
      negativePrompt: 'bad hands',
      sourceCharacterId: 'chain-1',
    });
    const overrideRes = await executeAgentCommand('add_comic_anchor', {
      castId: 'c1',
      label: '雨中女主',
      prompt: 'custom prompt',
      sourceCharacterId: 'explicit-chain',
      x: 0.4,
      y: 0.4,
    }, false) as { anchor: ComicAnchor };
    expect(overrideRes.anchor).toMatchObject({
      label: '雨中女主',
      prompt: 'custom prompt',
      negativePrompt: 'bad hands',
      sourceCharacterId: 'explicit-chain',
    });

    // 新增页：返回页摘要，且不继承当前页已装配的收费精准参考
    const added = await executeAgentCommand('add_comic_page', { title: '第二页', layout: 'single-frame' }, false) as {
      ok: boolean; bookId: string; pageId: string; pageNumber: number; pageCount: number; title: string;
    };
    expect(added).toMatchObject({
      ok: true,
      bookId: initialPage.bookId,
      pageNumber: 2,
      pageCount: 2,
      title: '第二页',
    });
    expect(added.pageId).not.toBe(initialPage.pageId);
    const afterAddPage = await readPage();
    expect(afterAddPage).toMatchObject({
      pageId: added.pageId,
      pageNumber: 2,
      pageCount: 2,
    });
    const stateAfterAdd = await executeAgentCommand('get_comic_studio_state', {}, true) as {
      page: { id: string; title: string };
    };
    expect(stateAfterAdd.page).toMatchObject({ id: added.pageId, title: '第二页' });
    const castAfterAdd = await executeAgentCommand('list_comic_cast', {}, true) as { castMembers: ComicBookCastMember[] };
    expect(castAfterAdd.castMembers).toEqual(logged.castMembers);
    expect(afterAddPage.panels).toHaveLength(1);

    // 第二页写提示词并复制第三页
    await executeAgentCommand('edit_comic_panel', {
      pageId: added.pageId,
      panelId: afterAddPage.panels[0].id,
      prompt: '第二页画面',
    }, false);
    const duplicated = await executeAgentCommand('duplicate_comic_page', { pageId: added.pageId }, false) as {
      ok: boolean; bookId: string; pageId: string; pageNumber: number; pageCount: number; title: string;
    };
    expect(duplicated).toMatchObject({
      ok: true,
      bookId: initialPage.bookId,
      pageNumber: 3,
      pageCount: 3,
      title: '第二页 副本',
    });
    expect(duplicated.pageId).not.toBe(added.pageId);
    const afterDuplicate = await readPage();
    expect(afterDuplicate).toMatchObject({ pageId: duplicated.pageId, pageNumber: 3, pageCount: 3 });

    // 页序：完整 pageIds 排列 + 1 起始 fromIndex/toIndex
    const reorderedByIds = await executeAgentCommand('reorder_comic_pages', {
      pageIds: [duplicated.pageId, initialPage.pageId, added.pageId],
    }, false) as { ok: boolean; bookId: string; pageCount: number; pageIds: string[]; activePageId: string };
    expect(reorderedByIds).toEqual({
      ok: true,
      bookId: initialPage.bookId,
      pageCount: 3,
      pageIds: [duplicated.pageId, initialPage.pageId, added.pageId],
      activePageId: duplicated.pageId,
    });
    const reorderedByIndex = await executeAgentCommand('reorder_comic_pages', { fromIndex: 1, toIndex: 3 }, false) as {
      pageIds: string[];
    };
    expect(reorderedByIndex.pageIds).toEqual([initialPage.pageId, added.pageId, duplicated.pageId]);
    await expect(
      executeAgentCommand('reorder_comic_pages', { fromIndex: 1, toIndex: 9 }, false),
    ).rejects.toThrow(/页码超出/);

    // 删除：standard 走确认弹窗，取消返回 cancelled；full 直接删除
    const pendingDelete = executeAgentCommand('delete_comic_page', {
      pageId: duplicated.pageId,
      agentPermissionMode: 'standard',
    }, false);
    const deleteDialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(deleteDialog).getByRole('button', { name: '取消' }));
    await expect(pendingDelete).resolves.toEqual({ ok: false, cancelled: true, pageId: duplicated.pageId });

    const deleted = await executeAgentCommand('delete_comic_page', {
      pageId: duplicated.pageId,
      agentPermissionMode: 'full',
    }, false) as { ok: boolean; bookId: string; deletedPageId: string; activePageId: string; pageCount: number };
    expect(deleted).toEqual({
      ok: true,
      bookId: initialPage.bookId,
      deletedPageId: duplicated.pageId,
      activePageId: initialPage.pageId,
      pageCount: 2,
    });
    const deletedSecond = await executeAgentCommand('delete_comic_page', {
      pageId: added.pageId,
      agentPermissionMode: 'full',
    }, false) as { pageCount: number; activePageId: string };
    expect(deletedSecond).toMatchObject({ pageCount: 1, activePageId: initialPage.pageId });
    await expect(
      executeAgentCommand('delete_comic_page', { pageId: initialPage.pageId, agentPermissionMode: 'full' }, false),
    ).rejects.toThrow(/最后一页/);
  });

  describe('出血与透明破格前景', () => {
    const button = (name: string) => screen.getByRole('button', { name });
    const click = (name: string) => fireEvent.click(button(name));
    const showPanel = () => fireEvent.click(screen.getByRole('tab', { name: '分镜' }));
    const readSaved = async () => {
      await act(async () => { fireEvent.keyDown(window, { key: 's', ctrlKey: true }); });
      return loadComicDraft();
    };
    function buildPage() {
      const page = createInitialComicDraft('two-horizontal');
      page.aiPage.generatedPageImage = { url: '/assets/base.png', width: page.width, height: page.height };
      page.aiPage.originalGeneratedPageImage = { ...page.aiPage.generatedPageImage, url: '/assets/first.png' };
      page.globalBasePrompt = 'ink, manga page, speech bubbles';
      return page;
    }
    function withBreakout() {
      const page = buildPage();
      page.aiPage.breakoutLayers = [{
        id: 'fg1', homePanelId: page.panels[0].id, prompt: 'jump', imageUrl: '/assets/fg.png',
        historyId: 'original-fg', x: 0.32, y: 0.17, rotation: 25, scale: 1.23,
        rimMode: 'smart', rimWidthPx: 2.5, allowBreakoutSides: { top: true },
      }];
      return page;
    }
    function mockGeneration(cost = 0) {
      localStorage.setItem('nai_api_key', 'test-key');
      vi.spyOn(naiRuntime, 'getNaiRuntimeConfig').mockResolvedValue(null as never);
      vi.spyOn(anlasBudget, 'usageForCostEstimate').mockResolvedValue(false);
      vi.spyOn(anlasBudget, 'estimateV45GenerationCost').mockReturnValue(cost);
      vi.spyOn(naiChannel, 'getNaiChannelMode').mockReturnValue('subscription' as never);
      const pool = vi.spyOn(naiKeyPool, 'prepareGenerationWithPool').mockResolvedValue({ pooled: false } as never);
      const descriptor = vi.spyOn(naiService, 'buildGenerationJobDescriptor').mockResolvedValue({} as never);
      vi.spyOn(generationSeries, 'subscribeGenerationSeries').mockReturnValue(() => {});
      const begin = vi.spyOn(generationSeries, 'beginGenerationSeries').mockImplementation(() => ({
        session: {
          state: 'done', stopped: false,
          lastSavedItem: { id: 'saved-fg', imageUrl: '/assets/new-fg.png', params: { seed: 291 } },
        },
        settle: Promise.resolve({ success: true }),
      } as never));
      return { descriptor, begin, pool };
    }

    it('属性四向贴边、撤销和退回作品边距，不改画格自定线宽', async () => {
      const page = buildPage();
      page.panels = [page.panels[0]];
      page.marginX = 0.09;
      page.marginY = 0.06;
      page.panels[0].borderWidth = 5;
      await renderWithDraftPage(page);
      showPanel();
      for (const side of ['上', '右', '下', '左']) {
        click(`向${side}出血`);
        expect(button(`向${side}出血`).getAttribute('aria-pressed')).toBe('true');
      }
      const full = await readSaved();
      expect(full.panels[0].points).toEqual(rectToPolygon(0, 0, 1, 1));
      expect(full.panels[0].borderWidth).toBe(5);
      click('撤销');
      expect(button('向左出血').getAttribute('aria-pressed')).toBe('false');
      for (const side of ['上', '右', '下']) expect(button(`向${side}出血`).getAttribute('aria-pressed')).toBe('true');
      click('重做');
      click('向左出血');
      click('向下出血');
      const restored = await readSaved();
      expect(restored.panels[0].points[0].x).toBeCloseTo(0.09);
      expect(restored.panels[0].points[2].y).toBeCloseTo(0.94);
    });

    it('删除所属格保留前景，可重新分配、撤销和独立删除', async () => {
      const page = withBreakout();
      await renderWithDraftPage(page);
      showPanel();
      click('切换到第 1 格');
      fireEvent.keyDown(window, { key: 'Delete' });
      expect(screen.getByText('待分配')).toBeTruthy();
      const removed = await readSaved();
      expect(removed.panels).toHaveLength(1);
      expect(removed.aiPage.breakoutLayers?.[0]).toMatchObject(page.aiPage.breakoutLayers![0]);
      click('撤销');
      expect(screen.queryByText('待分配')).toBeNull();
      click('重做');
      fireEvent.change(screen.getByRole('combobox', { name: '分配到画格' }), { target: { value: page.panels[1].id } });
      expect(screen.queryByText('待分配')).toBeNull();
      expect(button('智能白边').getAttribute('aria-pressed')).toBe('true');
      click('全局白边');
      click('向右破出');
      const reassigned = await readSaved();
      expect(reassigned.aiPage.breakoutLayers?.[0]).toMatchObject({
        id: 'fg1', historyId: 'original-fg', imageUrl: '/assets/fg.png', homePanelId: page.panels[1].id,
        scale: 1.23, rotation: 25, rimMode: 'full', allowBreakoutSides: { top: true, right: true },
      });
      expect(reassigned.aiPage.breakoutLayers![0].y).toBeGreaterThan(0.5);
      click('删除破格前景');
      expect((await readSaved()).aiPage.breakoutLayers).toEqual([]);
      click('撤销');
      click('编辑破格前景 1');
      click('暂时隐藏前景');
      fireEvent.keyDown(window, { key: 'Delete' });
      expect((await readSaved()).aiPage.breakoutLayers).toHaveLength(1);
      click('显示前景');
      expect(button('向右破出').getAttribute('aria-pressed')).toBe('true');
      fireEvent.keyDown(window, { key: 'Delete' });
      expect((await readSaved()).aiPage.breakoutLayers).toEqual([]);
    });

    it('撤销重新分配后，Delete 不会误删已经回到待分配的前景', async () => {
      const page = withBreakout();
      page.panels = page.panels.slice(1);
      await renderWithDraftPage(page);
      showPanel();
      fireEvent.change(screen.getByRole('combobox', { name: '分配到画格' }), { target: { value: page.panels[0].id } });
      expect(button('重新生成破格前景')).toBeTruthy();
      click('撤销');
      expect(screen.getByText('待分配')).toBeTruthy();
      fireEvent.keyDown(window, { key: 'Delete' });
      const after = await readSaved();
      expect(after.aiPage.breakoutLayers?.[0]).toMatchObject(page.aiPage.breakoutLayers![0]);
      expect(after.panels).toHaveLength(1);
    });

    it('重新生成弹窗内按撤销不会改动下层前景', async () => {
      const page = withBreakout();
      await renderWithDraftPage(page);
      showPanel();
      click('编辑破格前景 1');
      click('全局白边');
      click('重新生成破格前景');
      fireEvent.keyDown(screen.getByRole('dialog', { name: '重新生成破格前景' }), { key: 'z', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'Escape' });
      expect((await readSaved()).aiPage.breakoutLayers?.[0].rimMode).toBe('full');
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
      expect((await readSaved()).aiPage.breakoutLayers?.[0].rimMode).toBe('smart');
    });

    it('最后一格被删除后待分配前景仍可见，补画后可直接复用', async () => {
      const page = withBreakout();
      page.panels = page.panels.slice(0, 1);
      await renderWithDraftPage(page);
      showPanel();
      click('切换到第 1 格');
      fireEvent.keyDown(window, { key: 'Delete' });
      expect(screen.getByText('待分配')).toBeTruthy();
      expect(screen.queryByRole('combobox', { name: '分配到画格' })).toBeNull();
      click('新建分镜格');
      const select = screen.getByRole('combobox', { name: '分配到画格' }) as HTMLSelectElement;
      fireEvent.change(select, { target: { value: select.options[1].value } });
      expect(button('返回画格')).toBeTruthy();
      expect((await readSaved()).aiPage.breakoutLayers?.[0].imageUrl).toBe('/assets/fg.png');
    });

    it('本话角色可一键带入两类词，确认实际费用后只提交一张，保留整页与原图', async () => {
      const page = buildPage();
      const spec = buildDefaultComicBookSpec('manga-portrait');
      spec.castMembers = [{ id: 'kit', label: '斑点', prompt: 'cat, scarf', negativePrompt: 'collar' }];
      const book = createComicBook('测试', [page], { id: 'comic-fg', spec });
      book.revision = 1;
      vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [book], syncedToServer: false });
      vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({ ok: true, book, syncedToServer: true }));
      const { descriptor, begin } = mockGeneration(8);
      renderStudio();
      showPanel();
      await screen.findByRole('button', { name: '添加本话角色定位：斑点' });
      click('切换到第 2 格');
      click('添加破格前景');
      const dialog = screen.getByRole('dialog', { name: '添加破格前景' });
      expect((within(dialog).getByRole('button', { name: '生成透明前景' }) as HTMLButtonElement).disabled).toBe(true);
      const input = within(dialog).getByLabelText('前景提示词') as HTMLTextAreaElement;
      fireEvent.change(input, { target: { value: 'running' } });
      click('斑点');
      click('斑点');
      expect(input.value).toBe('cat, scarf, running');
      fireEvent.click(within(dialog).getByRole('button', { name: '负面词' }));
      expect((within(dialog).getByLabelText('前景负面词') as HTMLTextAreaElement).value).toBe('collar');
      click('生成透明前景');
      const confirm = await screen.findByRole('alertdialog');
      expect(descriptor).not.toHaveBeenCalled();
      fireEvent.click(within(confirm).getByRole('button', { name: '取消' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(begin).not.toHaveBeenCalled();
      expect(input.value).toBe('cat, scarf, running');
      await screen.findByRole('button', { name: '生成透明前景' });
      click('生成透明前景');
      fireEvent.click(await screen.findByRole('button', { name: '消耗 8 点生成' }));
      await screen.findByRole('button', { name: '智能白边' });
      expect(descriptor).toHaveBeenCalledTimes(1);
      expect(descriptor).toHaveBeenCalledWith(expect.objectContaining({
        operation: 'text-to-image', approvedCost: 8, params: expect.objectContaining({ transparent: true, alphaMode: 'straight' }),
        prompt: expect.stringContaining('cat, scarf, running'), negative: expect.stringContaining('collar'),
      }));
      expect(descriptor.mock.calls[0][0].prompt).not.toContain('manga page');
      expect(begin).toHaveBeenCalledTimes(1);
      expect(begin).toHaveBeenCalledWith(expect.objectContaining({ count: 1 }));
      const saved = await readSaved();
      expect(saved.aiPage.generatedPageImage).toEqual(page.aiPage.generatedPageImage);
      expect(saved.aiPage.originalGeneratedPageImage).toEqual(page.aiPage.originalGeneratedPageImage);
      expect(saved.aiPage.breakoutLayers?.[0]).toMatchObject({
        homePanelId: page.panels[1].id, imageUrl: '/assets/new-fg.png', historyId: 'saved-fg',
        rimMode: 'smart', rimWidthPx: 2.5, allowBreakoutSides: { top: true }, seed: 291,
      });
      click('撤销');
      expect((await readSaved()).aiPage.breakoutLayers ?? []).toHaveLength(0);
    });

    it('主按钮与费用跟随前景选择，点回画格才恢复整页生成', async () => {
      const page = withBreakout();
      page.globalBasePrompt = '';
      page.panels.forEach(panel => { panel.prompt = ''; });
      const { begin } = mockGeneration(4);
      vi.spyOn(anlasBudget, 'estimateImageEditCost').mockReturnValue(21);
      await renderWithDraftPage(page);
      showPanel();
      expect(button('重新生成整页').textContent).toContain('21');
      click('编辑破格前景 1');
      expect(screen.queryByRole('button', { name: '重新生成整页' })).toBeNull();
      expect(button('重新生成破格前景').textContent).toContain('4');
      expect(button('重新生成破格前景').textContent).not.toContain('21');
      click('重新生成破格前景');
      expect((screen.getByLabelText('前景提示词') as HTMLTextAreaElement).value).toBe('jump');
      expect(begin).not.toHaveBeenCalled();
      fireEvent.keyDown(window, { key: 'Escape' });
      click('切换到第 2 格');
      expect(screen.queryByRole('button', { name: '重新生成破格前景' })).toBeNull();
      expect(button('重新生成整页').textContent).toContain('21');
      expect(begin).not.toHaveBeenCalled();
    });

    it('重新生成失败时保留旧图和输入，主动重试成功才原位替换', async () => {
      const page = withBreakout();
      const { begin } = mockGeneration();
      begin.mockImplementationOnce(() => ({
        session: { state: 'done' }, settle: Promise.resolve({ success: false, error: '生成错误' }),
      } as never));
      const { notify } = await renderWithDraftPage(page);
      showPanel();
      click('编辑破格前景 1');
      click('无白边');
      click('重新生成破格前景');
      fireEvent.change(screen.getByLabelText('前景提示词'), { target: { value: 'new action' } });
      click('生成透明前景');
      await waitFor(() => expect(notify).toHaveBeenCalledWith('生成错误', 'error'));
      expect(begin).toHaveBeenCalledTimes(1);
      expect((screen.getByLabelText('前景提示词') as HTMLTextAreaElement).value).toBe('new action');
      expect((screen.getByAltText('') as HTMLImageElement).getAttribute('src')).toBe('/assets/fg.png');
      click('生成透明前景');
      await waitFor(() => expect(screen.queryByRole('dialog', { name: '重新生成破格前景' })).toBeNull());
      const saved = await readSaved();
      expect(saved.aiPage.breakoutLayers).toHaveLength(1);
      expect(saved.aiPage.breakoutLayers?.[0]).toMatchObject({
        ...page.aiPage.breakoutLayers![0], historyId: 'saved-fg', imageUrl: '/assets/new-fg.png', rimMode: 'none', prompt: 'new action',
      });
      click('撤销');
      expect((await readSaved()).aiPage.breakoutLayers?.[0].imageUrl).toBe('/assets/fg.png');
    });

    it('生成中可停止，晚到的保存结果不会覆盖已有透明前景', async () => {
      const page = withBreakout();
      const { begin } = mockGeneration();
      let settle!: (result: { success: boolean }) => void;
      const late = new Promise<{ success: boolean }>(resolve => { settle = resolve; });
      const stop = vi.spyOn(generationSeries, 'stopGenerationSeriesSession').mockImplementation(() => {});
      begin.mockImplementationOnce(() => ({
        session: { state: 'waiting', lastSavedItem: { id: 'late', imageUrl: '/assets/late.png' } },
        settle: late,
      } as never));
      await renderWithDraftPage(page);
      showPanel();
      click('编辑破格前景 1');
      click('重新生成破格前景');
      const dialog = screen.getByRole('dialog', { name: '重新生成破格前景' });
      click('生成透明前景');
      await waitFor(() => expect(begin).toHaveBeenCalledTimes(1));
      fireEvent.click(within(dialog).getByRole('button', { name: '停止生成' }));
      expect(stop).toHaveBeenCalledOnce();
      await act(async () => { settle({ success: true }); });
      expect(within(dialog).getByRole('button', { name: '生成透明前景' })).toBeTruthy();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect((await readSaved()).aiPage.breakoutLayers?.[0]).toMatchObject(page.aiPage.breakoutLayers![0]);
      expect(begin).toHaveBeenCalledTimes(1);
    });

    it('整页和透明前景共用本页配置，切换模型和密钥不提交，按次生成绕过 Key 池', async () => {
      const { begin, descriptor, pool } = mockGeneration(8);
      vi.spyOn(naiKeyVault, 'list').mockResolvedValue([
        { id: 'primary', name: '主用', key: 'test-key', createdAt: 1 },
        { id: 'secondary', name: '备用', key: 'test-secondary', createdAt: 2, billingMode: 'per-use' },
      ]);
      await renderWithDraftPage(buildPage());
      click('生成选项');
      const settings = within(screen.getByRole('dialog', { name: '生成选项' }));
      fireEvent.change(await settings.findByRole('combobox', { name: '使用密钥' }), { target: { value: 'secondary' } });
      fireEvent.click(settings.getByRole('button', { name: /Medium/ }));
      expect(settings.getByLabelText('生成步数')).toHaveProperty('value', '14');
      expect(settings.getByLabelText('生成步数')).toHaveProperty('disabled', true);
      fireEvent.keyDown(window, { key: 'Escape' });
      showPanel();
      click('添加破格前景');
      const dialog = within(screen.getByRole('dialog', { name: '添加破格前景' }));
      fireEvent.change(dialog.getByLabelText('前景提示词'), { target: { value: 'bird' } });
      fireEvent.click(dialog.getByRole('button', { name: '生成选项' }));
      const foreground = within(screen.getByRole('dialog', { name: '生成选项' }));
      expect(foreground.getByLabelText('使用密钥')).toHaveProperty('value', 'secondary');
      expect(foreground.getByLabelText('生成步数')).toHaveProperty('value', '14');
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(dialog.getByLabelText('前景提示词')).toHaveProperty('value', 'bird');
      expect(descriptor).not.toHaveBeenCalled();
      expect(begin).not.toHaveBeenCalled();
      click('生成透明前景');
      await waitFor(() => expect(begin).toHaveBeenCalledOnce());
      expect(begin).toHaveBeenCalledWith(expect.objectContaining({ key: 'test-secondary', isolatedKey: true }));
      expect(descriptor).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'test-secondary', approvedCost: 0 }));
      expect(pool).not.toHaveBeenCalled();
      expect(localStorage.getItem('nai_api_key')).toBe('test-key');
    });

    it('没有可用 Key 时不提交，Key 池选中免费额度后可原样继续', async () => {
      const page = buildPage();
      const { begin, descriptor, pool } = mockGeneration();
      localStorage.removeItem('nai_api_key');
      const { notify } = await renderWithDraftPage(page);
      showPanel();
      click('添加破格前景');
      fireEvent.change(screen.getByLabelText('前景提示词'), { target: { value: 'flying cat' } });
      click('生成透明前景');
      await waitFor(() => expect(notify).toHaveBeenCalledWith('请先在全局设置中配置 NovelAI API Key', 'error'));
      expect(descriptor).not.toHaveBeenCalled();
      pool.mockResolvedValue({ pooled: true, ok: true, key: 'test-pool', info: { tier: 3, usage: { isNegative: false } } } as never);
      click('生成透明前景');
      await screen.findByRole('button', { name: '返回画格' });
      expect(begin).toHaveBeenCalledWith(expect.objectContaining({ count: 1, key: 'test-pool' }));
      expect(descriptor.mock.calls[0][0].approvedCost).toBe(0);
      expect(descriptor.mock.calls[0][0].history.subjectPrompt).toBe('flying cat');
    });

    it('自由排版不提供出血操作，Key 池无额度时保留输入并拒绝提交', async () => {
      const page = buildPage();
      page.aiPage.layoutLockMode = 'txt2img';
      const { begin, pool } = mockGeneration();
      pool.mockResolvedValue({ pooled: true, ok: false, message: '今日额度用尽' } as never);
      const { notify } = await renderWithDraftPage(page);
      showPanel();
      expect(screen.queryByRole('button', { name: '向上出血' })).toBeNull();
      click('添加破格前景');
      fireEvent.change(screen.getByLabelText('前景提示词'), { target: { value: 'flying cat' } });
      click('生成透明前景');
      await waitFor(() => expect(notify).toHaveBeenCalledWith('今日额度用尽', 'error'));
      expect(begin).not.toHaveBeenCalled();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: '添加破格前景' })).toBeNull();
      expect(button('添加破格前景')).toBeTruthy();
    });
  });

  it('本话角色保留文字定位，设定页不装配角色参考', async () => {
    const page = createInitialComicDraft();
    const spec = buildDefaultComicBookSpec('manga-portrait');
    spec.castMembers = [
      {
        id: 'c1',
        label: '女主',
        prompt: '1girl',
      },
      {
        id: 'c2',
        label: '男主',
        prompt: '1boy',
      },
    ];
    const book = createComicBook('本话角色测试', [page], { id: 'book-cast-ui', spec });
    book.revision = 1;
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [book], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async bookArg => ({
      ok: true,
      book: bookArg,
      syncedToServer: true,
    }));
    renderStudio();
    await waitFor(async () => {
      const info = await executeAgentCommand('read_comic_page', {}, true) as { pageId: string; bookTitle: string };
      expect(info.pageId).toBe(page.id);
      expect(info.bookTitle).toBe('本话角色测试');
    });

    expect(screen.queryByRole('button', { name: '全选参考' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^分镜/ }));
    fireEvent.click(screen.getByRole('button', { name: '添加本话角色定位：女主' }));
    expect(screen.getByDisplayValue('1girl')).toBeTruthy();
  });

  it('applies a storyboard plan atomically to the current page and undoes in one step', async () => {
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({
      ok: true,
      book: { ...book, revision: 1 },
      syncedToServer: true,
    }));
    renderStudio();
    const before = await executeAgentCommand('read_comic_page', {}, true) as { pageId: string; panels: unknown[] };
    const pageId = before.pageId;
    const storyboard = {
      pageId,
      title: '暴雨车站',
      layoutLockMode: 'txt2img' as const,
      dialogueMode: 'ai-bubble' as const,
      guidePanels: [
        { label: '上格', summary: '站台', visualNote: 'wide shot, rainy station', x: 0.04, y: 0.04, width: 0.92, height: 0.44 },
        { label: '下格', summary: '特写', visualNote: 'close-up, eyes', x: 0.04, y: 0.52, width: 0.92, height: 0.44 },
      ],
      anchors: [
        { kind: 'character', label: '女主', prompt: '1girl, silver hair', x: 0.5, y: 0.26 },
        { kind: 'bubble', label: '台词', bubbleText: '快走', bubbleShape: 'oval', x: 0.5, y: 0.74 },
      ],
    };

    await expect(
      executeAgentCommand('apply_comic_storyboard', { ...storyboard, pageId: 'other-page' }, false),
    ).rejects.toThrow(/当前页与目标页不同/);

    const applied = await executeAgentCommand('apply_comic_storyboard', storyboard, false) as {
      ok: boolean;
      pageId: string;
      panelCount: number;
      panelIds: string[];
      anchorCount: number;
      layoutLockMode: string;
      dialogueMode: string;
    };
    expect(applied).toMatchObject({
      ok: true,
      pageId,
      panelCount: 2,
      anchorCount: 2,
      layoutLockMode: 'txt2img',
      dialogueMode: 'ai-bubble',
    });
    expect(applied.panelIds).toHaveLength(2);

    const pageAfter = await executeAgentCommand('read_comic_page', {}, true) as {
      dialogueMode: string;
      panels: Array<{ id: string }>;
    };
    const stateAfter = await executeAgentCommand('get_comic_studio_state', {}, true) as {
      page: { title: string };
    };
    expect(stateAfter.page.title).toBe('暴雨车站');
    expect(pageAfter.dialogueMode).toBe('ai-bubble');
    expect(pageAfter.panels.map(panel => panel.id)).toEqual(applied.panelIds);

    const readDetail = await executeAgentCommand('read_comic_page', { panelId: applied.panelIds[0] }, true) as {
      panels: Array<{ id: string; prompt?: string }>;
    };
    expect(readDetail.panels[0].prompt).toBe('wide shot, rainy station, 站台');

    const listedAnchors = await executeAgentCommand('list_comic_anchors', { panelId: applied.panelIds[0] }, true) as {
      anchors: Array<{ kind: string; label: string; x: number; y: number }>;
    };
    expect(listedAnchors.anchors).toHaveLength(1);
    expect(listedAnchors.anchors[0]).toMatchObject({ kind: 'character', label: '女主' });
    expect(listedAnchors.anchors[0].x).toBeCloseTo(0.5, 2);
    expect(listedAnchors.anchors[0].y).toBeCloseTo(0.5, 2);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    const afterUndo = await executeAgentCommand('read_comic_page', {}, true) as {
      dialogueMode: string;
      panels: unknown[];
    };
    expect(afterUndo.panels).toHaveLength(before.panels.length);
    expect(afterUndo.dialogueMode).toBe('clean-vector');
  });

  it('guards generate_comic_page by permission mode and caches completed requestId results', async () => {
    localStorage.setItem('nai_api_key', 'test-key');
    vi.spyOn(comicBookshelfService, 'loadBooks').mockResolvedValue({ books: [], syncedToServer: false });
    vi.spyOn(comicBookshelfService, 'saveBook').mockImplementation(async book => ({
      ok: true,
      book: { ...book, revision: 1 },
      syncedToServer: true,
    }));
    vi.spyOn(naiRuntime, 'getNaiRuntimeConfig').mockResolvedValue(null as never);
    vi.spyOn(naiKeyPool, 'prepareGenerationWithPool').mockResolvedValue({ pooled: false } as never);
    vi.spyOn(anlasBudget, 'usageForCostEstimate').mockResolvedValue(false);
    const costSpy = vi.spyOn(anlasBudget, 'estimateV45GenerationCost').mockReturnValue(5);
    vi.spyOn(anlasBudget, 'estimateImageEditCost').mockReturnValue(0);
    vi.spyOn(naiChannel, 'getNaiChannelMode').mockReturnValue('subscription' as never);
    vi.spyOn(comicPageEngine, 'planComicPageZones').mockReturnValue({
      zones: [{
        zoneIndex: 0,
        label: '整页',
        rect: { x: 0, y: 0, width: 1, height: 1 },
        resolution: { width: 832, height: 1216 },
        panelIds: [],
        guidePanels: [],
        zoneAnchors: [],
        activeSlotCount: 0,
        mergedGhostBgCount: 0,
        guardLevel: 'ok',
      }],
      overallLevel: 'ok',
      effectiveSplit: 'single',
      autoSplitTriggered: false,
      splitRatio: 0.5,
    } as never);
    vi.spyOn(comicPageEngine, 'resolveComicPageOperation').mockReturnValue({
      operation: 'text-to-image',
      lockConfig: { strength: 0.65, noise: 0 } as never,
    });
    vi.spyOn(comicPageEngine, 'buildComicPageZoneRequest').mockReturnValue({
      operation: 'text-to-image',
      params: { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 20 },
      prompt: '1girl',
      negative: '',
      warnings: [],
    } as never);
    vi.spyOn(naiService, 'buildGenerationJobDescriptor').mockResolvedValue({
      history: { params: { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 20 } },
    } as never);
    vi.spyOn(generationSeries, 'subscribeGenerationSeries').mockReturnValue(() => {});
    const beginSpy = vi.spyOn(generationSeries, 'beginGenerationSeries').mockImplementation((() => {
      const session = {
        state: 'preparing',
        stopped: false,
        awaiting: undefined,
        lastSavedItem: undefined as unknown,
        progress: { current: 0, total: 1, stopping: false },
      };
      const settle = Promise.resolve().then(() => {
        session.state = 'done';
        session.lastSavedItem = {
          id: 'hist-agent-1',
          imageUrl: 'https://example.test/agent-page.png',
          prompt: '1girl',
          negativePrompt: '',
          params: { width: 832, height: 1216 },
          createdAt: 1,
        };
        return { success: true };
      });
      return { session, settle };
    }) as never);

    renderStudio();
    const pageId = (await executeAgentCommand('read_comic_page', {}, true) as { pageId: string }).pageId;
    await executeAgentCommand('edit_comic_panel', { pageId, prompt: '1girl, rainy station' }, false);

    const blocked = await executeAgentCommand('generate_comic_page', {
      pageId,
      agentPermissionMode: 'read_only',
      requestId: 'req-blocked',
    }, false) as ComicAgentGeneratePageResult;
    expect(blocked).toEqual({
      ok: false,
      outcome: 'blocked',
      requestId: 'req-blocked',
      pageId,
      error: '当前为只读权限，不能生成漫画图片',
    });
    expect(beginSpy).not.toHaveBeenCalled();

    const pendingStandard = executeAgentCommand('generate_comic_page', {
      pageId,
      agentPermissionMode: 'standard',
      requestId: 'req-cancel',
    }, false);
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/本次生成分为 1 区/)).toBeTruthy();
    expect(within(dialog).getByText(/5 Anlas/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    await expect(pendingStandard).resolves.toEqual({
      ok: false,
      outcome: 'cancelled',
      requestId: 'req-cancel',
      pageId,
      zoneCount: 1,
      estimatedCost: 5,
    });
    expect(beginSpy).not.toHaveBeenCalled();

    costSpy.mockReturnValue(5);
    const completed = await executeAgentCommand('generate_comic_page', {
      pageId,
      agentPermissionMode: 'full',
      requestId: 'req-full',
      layoutLockMode: 'txt2img',
    }, false) as ComicAgentGeneratePageResult;
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(beginSpy).toHaveBeenCalledTimes(1);
    expect(completed).toMatchObject({
      ok: true,
      outcome: 'completed',
      requestId: 'req-full',
      pageId,
      layoutLockMode: 'txt2img',
      operation: 'text-to-image',
      zoneCount: 1,
      estimatedCost: 5,
      historyId: 'hist-agent-1',
      historyIds: ['hist-agent-1'],
      finalImage: { url: 'https://example.test/agent-page.png', width: 832, height: 1216 },
    });
    expect(typeof completed.bookId).toBe('string');
    expect(completed.pageNumber).toBe(1);

    const replay = await executeAgentCommand('generate_comic_page', {
      pageId,
      agentPermissionMode: 'full',
      requestId: 'req-full',
    }, false) as ComicAgentGeneratePageResult;
    expect(replay).toEqual(completed);
    expect(beginSpy).toHaveBeenCalledTimes(1);

    await act(async () => { await Promise.resolve(); });
    costSpy.mockReturnValue(0);
    const freeSingle = await executeAgentCommand('generate_comic_page', {
      pageId,
      agentPermissionMode: 'standard',
      requestId: 'req-free',
    }, false) as ComicAgentGeneratePageResult;
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(freeSingle).toMatchObject({
      ok: true,
      outcome: 'completed',
      requestId: 'req-free',
      pageId,
      zoneCount: 1,
      estimatedCost: 0,
    });
    expect(beginSpy).toHaveBeenCalledTimes(2);
  });
});

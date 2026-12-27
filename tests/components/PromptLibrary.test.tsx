// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render as renderView, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PromptLibraryBrowser } from '../../components/PromptLibraryBrowser';
import * as libraries from '../../components/PromptLibrary';
import type { PromptChain } from '../../types';
import { PromptLibraryContext } from '../../components/PromptLibraryAccess';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';
import * as naiRuntime from '../../services/naiRuntime';
import * as coverApi from '../../services/promptLibraryCoverApi';
import * as coverGeneration from '../../services/promptLibraryCoverGeneration';
import * as tagDictionary from '../../services/tagDictionary';
import * as tagTranslations from '../../services/tagTranslations';

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (target.classList.contains('chain-masonry')) {
        this.callback([{ target, contentRect: { width: 800 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
    }
    unobserve() {}
    disconnect() {}
  });
});

const render = (ui: React.ReactNode) => renderView(<ConfirmDialogProvider>{ui}</ConfirmDialogProvider>);

vi.mock('../../components/HistoryImagePicker', () => ({ HistoryImagePicker: () => null }));
vi.mock('../../services/promptLibraryUsage', () => ({
  PROMPT_LIBRARY_USAGE_PAGE_SIZE: 24,
  PROMPT_LIBRARY_USAGE_PREVIEW_SIZE: 6,
  fetchPromptLibraryUsageSummary: async () => ({ items: [], linkedImages: 0, entries: 0 }),
  fetchPromptLibraryUsageImages: async () => ({ items: [], count: 0, limit: 24, offset: 0 }),
}));
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

const chains = [
  { id: 'a', type: 'appearance', name: '形象甲', basePrompt: 'silver_hair', params: {}, tags: [] },
  { id: 's', type: 'scene', name: '雨夜', basePrompt: 'rainy_street', params: {}, tags: [] },
  { id: 'style', type: 'style', name: '普通风格串', params: {}, tags: [] },
] as unknown as PromptChain[];
const props = () => ({ chains, onCreate: vi.fn(), onSelect: vi.fn(), onUpdateChain: vi.fn(), onDelete: vi.fn(), notify: vi.fn() });

it('独立编辑只保留一个窗口标题和滚动正文，名称正文在文件夹前，封面使用固定比例容器', () => {
  const directories = { revision: 1, nodes: [{ id: 'light', parentId: null, name: '光照' }] };
  const entry = { ...chains[0], previewImage: '/synthetic/cover.png' };
  render(
    <PromptLibraryContext.Provider value={{ chains: [entry], directories, save: vi.fn() }}>
      <libraries.PromptLibraryEntryEditor {...props()} chains={[entry]} entry={entry} onClose={vi.fn()} />
    </PromptLibraryContext.Provider>,
  );
  const dialog = screen.getByRole('dialog', { name: entry.name });
  expect(dialog.querySelectorAll('header')).toHaveLength(1);
  expect(dialog.querySelector('.workspace-command-bar')).toBeNull();
  const prompt = screen.getByRole('combobox', { name: '英文提示词' });
  expect(prompt.compareDocumentPosition(screen.getByText('选择文件夹')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const cover = screen.getByRole('img', { name: '封面预览' });
  expect(cover.closest('.aspect-\\[4\\/3\\]')).toBeTruthy();
  expect(cover.classList.contains('object-contain')).toBe(true);
  expect(screen.getByRole('button', { name: '保存' }).getAttribute('data-tone')).toBe('save');
});

it('片段关闭可保存最新草稿后离开，取消确认不覆盖后续输入', async () => {
  const p = props(), close = vi.fn();
  render(<libraries.PromptLibraryEntryEditor {...p} entry={chains[0]} onClose={close} />);
  fireEvent.change(screen.getByRole('textbox', { name: '形象名称' }), { target: { value: '第一次修改' } });
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  fireEvent.click(await screen.findByRole('button', { name: '取消' }));
  fireEvent.change(screen.getByRole('textbox', { name: '形象名称' }), { target: { value: '最后修改' } });
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  fireEvent.click(await screen.findByRole('button', { name: '保存并离开' }));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(p.onUpdateChain).toHaveBeenCalledExactlyOnceWith(chains[0].id, expect.objectContaining({ name: '最后修改' }));
});

describe('提示词片段详情编辑', () => {
  it.each(['name', 'prompt'])('已有超过12个标签的片段只改%s，编辑保存仍保留全部标签', async field => {
    const tags = Array.from({ length: 15 }, (_, index) => `标签${index + 1}`);
    const entry = { ...chains[0], tags };
    const p = { ...props(), chains: [entry] };
    render(<libraries.PromptLibraryEntryEditor {...p} entry={entry} onClose={vi.fn()} />);
    fireEvent.change(
      screen.getByRole(field === 'name' ? 'textbox' : 'combobox', { name: field === 'name' ? '形象名称' : '英文提示词' }),
      { target: { value: field === 'name' ? '改名后' : 'updated prompt' } },
    );
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(p.onUpdateChain).toHaveBeenCalledOnce());
    expect(p.onUpdateChain).toHaveBeenCalledWith(entry.id, expect.objectContaining({
      tags,
      ...(field === 'name' ? { name: '改名后' } : { basePrompt: 'updated prompt' }),
    }));
  });

  it('外层关闭请求沿用脏草稿确认，卸载清理关闭句柄', async () => {
    const requestCloseRef = { current: null as (() => void) | null }, onClose = vi.fn();
    const view = render(<libraries.PromptLibraryEntryEditor {...props()} entry={chains[0]} onClose={onClose} requestCloseRef={requestCloseRef} />);
    fireEvent.change(screen.getByRole('textbox', { name: '形象名称' }), { target: { value: '未保存' } });
    act(() => requestCloseRef.current?.());
    fireEvent.click(await screen.findByRole('button', { name: '取消' }));
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByRole('textbox', { name: '形象名称' }) as HTMLInputElement).value).toBe('未保存');
    act(() => requestCloseRef.current?.());
    fireEvent.click(await screen.findByRole('button', { name: '放弃修改' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    view.unmount();
    expect(requestCloseRef.current).toBeNull();
  });

  it.each(['appearance', 'general'] as const)('统一浏览直接复用%s片段详情，用途平铺可选且保存原参数并关闭', async kind => {
    const entry = {
      ...chains[0],
      type: kind === 'general' ? 'preset' : kind,
      params: {
        seed: 42,
        _collectedCategory: kind === 'general' ? 'general' : undefined,
        _promptLibrary: { bilingual: '银发', references: [] },
      },
      negativePrompt: 'blur',
      tags: ['旧自由标签'],
    } as unknown as PromptChain;
    const p = { ...props(), chains: [entry] }, onClose = vi.fn();
    render(<libraries.PromptLibraryEntryEditor {...p} entry={entry} onClose={onClose} />);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('tablist', { name: '提示词分类' })).toBeNull();
    // 弹窗模式也不再渲染重复的「中英对照」输入框，但保存时保留旧字段。
    expect(screen.queryByText('中英对照')).toBeNull();
    expect(screen.queryByRole('textbox', { name: '中英对照提示词' })).toBeNull();
    const name = screen.getByRole('textbox', { name: kind === 'general' ? '片段名称' : '形象名称' });
    expect((name as HTMLInputElement).value).toBe(entry.name);
    fireEvent.change(name, { target: { value: '修改后的名称' } });
    // 7 个用途芯片直接平铺，无需展开折叠壳，也不重复渲染 legend。
    expect(screen.queryByText('用途 Tag')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '外貌与设定' }));
    fireEvent.click(screen.getByRole('button', { name: '动作与神态' }));
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(p.onUpdateChain).toHaveBeenCalledWith(entry.id, expect.objectContaining({
      name: '修改后的名称',
      basePrompt: 'silver_hair',
      negativePrompt: 'blur',
      tags: ['旧自由标签'],
      params: expect.objectContaining({ seed: 42, _promptLibraryPurposes: ['appearance', 'pose'], _promptLibrary: { bilingual: '银发', references: [] } }),
    }));
    expect(p.onCreate).not.toHaveBeenCalled();
  });

  it('独立详情保存失败保留草稿，返回取消也保留编辑', async () => {
    const p = props(), onClose = vi.fn();
    p.onUpdateChain.mockRejectedValue(new Error('synthetic failure'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<libraries.PromptLibraryEntryEditor {...p} entry={chains[0]} onClose={onClose} />);
    fireEvent.change(screen.getByRole('textbox', { name: '形象名称' }), { target: { value: '未保存内容' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(p.notify).toHaveBeenCalledWith('保存失败，请稍后重试', 'error'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    fireEvent.click(await screen.findByRole('button', { name: '取消' }));
    expect((screen.getByRole('textbox', { name: '形象名称' }) as HTMLInputElement).value).toBe('未保存内容');
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    fireEvent.click(await screen.findByRole('button', { name: '放弃修改' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(screen.queryByRole('searchbox')).toBeNull();
  });
});

it('编辑自定义文件夹片段可调整归属，保留原提示词和生成参数', async () => {
  const directories = { revision: 1, nodes: [{ id: 'a', parentId: null, name: '道具', target: 'global' as const }, { id: 'b', parentId: 'a', name: '武器' }] };
  const entry = { ...chains[0], type: 'preset', params: { seed: 42, _collectedCategory: 'general', _promptLibraryDirectoryIds: ['a'] } } as unknown as PromptChain;
  const p = { ...props(), chains: [entry] };
  render(
    <PromptLibraryContext.Provider value={{ chains: [entry], directories, save: vi.fn() }}>
      <libraries.PromptLibraryEntryEditor {...p} entry={entry} onClose={vi.fn()} />
    </PromptLibraryContext.Provider>,
  );
  fireEvent.click(screen.getByRole('checkbox', { name: '道具' }));
  fireEvent.click(screen.getByText('选择文件夹'));
  fireEvent.click(screen.getByRole('button', { name: '展开目录「道具」' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '道具 / 武器' }));
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(p.onUpdateChain).toHaveBeenCalledOnce());
  expect(p.onUpdateChain.mock.calls[0][1]).toMatchObject({ basePrompt: 'silver_hair', params: { seed: 42, _promptLibraryDirectoryIds: ['b'] } });
});

it('侧栏片段详情精简重排：原地改名、顶栏 ghost 图标与溢出菜单、标题下双胶囊浮层、零空占位与旧字段兼容', async () => {
  const directories = {
    revision: 1,
    nodes: [
      { id: 'person-appearance', parentId: null, name: '人物', purpose: 'appearance' as const },
      { id: 'person-pose', parentId: null, name: '动作', purpose: 'pose' as const },
    ],
  };
  const entry = {
    ...chains[0],
    description: '纸张效果',
    previewImage: '/synthetic/cover.png',
    negativePrompt: 'lowres',
    params: { seed: 42, _promptLibraryPurposes: ['style'], _promptLibraryDirectoryIds: ['person-appearance'], _promptLibrary: { bilingual: '银发', references: [] } },
    tags: ['旧标签'],
  } as unknown as PromptChain;
  const save = vi.fn();
  const onUse = vi.fn();
  const onDelete = vi.fn();
  function Harness() {
    const [items, setItems] = React.useState([entry]);
    return (
      <PromptLibraryContext.Provider value={{ chains: items, directories, save: vi.fn() }}>
        <libraries.PromptLibraryEntryEditor
          panel
          entry={items[0]}
          chains={items}
          onClose={vi.fn()}
          onCreate={vi.fn()}
          onDelete={onDelete}
          onUse={onUse}
          notify={vi.fn()}
          onUpdateChain={async (id, updates) => {
            save(id, updates);
            setItems(previous => previous.map(item => (item.id === id ? { ...item, ...updates } : item)));
          }}
        />
      </PromptLibraryContext.Provider>
    );
  }
  render(<Harness />);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('button', { name: '编辑' })).toBeNull();
  // 正文中不再有重复的名称输入框与封面文字/三联按钮。
  expect(screen.queryByRole('textbox', { name: '形象名称' })).toBeNull();
  expect(screen.queryByText('封面')).toBeNull();
  expect(screen.queryByRole('button', { name: '重新生成封面' })).toBeNull();
  expect(screen.queryByRole('button', { name: '从历史选图' })).toBeNull();
  // 全页仅顶栏保留唯一复制按钮。
  expect(screen.getAllByRole('button', { name: /复制$/ })).toHaveLength(1);
  // 顶栏「送到实验室」可用。
  fireEvent.click(screen.getByRole('button', { name: '送到实验室' }));
  expect(onUse).toHaveBeenCalledOnce();
  // 初始保存按钮为 ghost 禁用态。
  const initialSave = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement;
  expect(initialSave.disabled).toBe(true);
  expect(initialSave.getAttribute('data-tone')).toBe('ghost');
  expect(initialSave.className).not.toContain('emerald');
  // 封面在提示词前，前景图层绝对定位贴合 4:3 容器并立即加载。
  const prompt = screen.getByRole('combobox', { name: '英文提示词' });
  const cover = screen.getByRole('button', { name: '查看封面原图' });
  const coverImg = screen.getByRole('img', { name: '封面预览' });
  expect(coverImg.parentElement?.className).toContain('absolute');
  expect(coverImg.parentElement?.className).toContain('inset-0');
  expect(coverImg.getAttribute('fetchpriority')).toBe('high');
  expect(cover.compareDocumentPosition(prompt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(prompt.closest('fieldset')?.className).not.toContain('lg:grid-cols');
  // 正文不再平铺文件夹与用途按钮墙，改成标题下两个可点击小胶囊。
  expect(screen.queryByText('跟随文件夹')).toBeNull();
  expect(screen.queryByRole('button', { name: '动作' })).toBeNull();
  expect(screen.queryByRole('button', { name: '服饰穿搭' })).toBeNull();
  const folderPill = screen.getByRole('button', { name: '人物' });
  const purposePill = screen.getByRole('button', { name: '外貌与设定' });
  expect(folderPill.closest('header')).toBeTruthy();
  expect(purposePill.closest('header')).toBeTruthy();
  expect(folderPill.getAttribute('title')).toBe('人物');
  expect(purposePill.getAttribute('title')).toBe('跟随文件夹：外貌与设定');
  expect(purposePill.className).not.toContain('border-indigo-300');
  // 清空按钮并入提示词与负面提示词标题同一行，不单独多占一行高度。
  const promptTitle = screen.getByText('提示词');
  const clearButtons = screen.getAllByRole('button', { name: '清空当前提示词' });
  expect(clearButtons).toHaveLength(2);
  expect(promptTitle.parentElement?.contains(clearButtons[0])).toBe(true);
  expect(screen.getByText('负面提示词').parentElement?.contains(clearButtons[1])).toBe(true);
  // 旧数据带中英对照时界面不再渲染重复框，空参考图彻底不渲染。
  expect(screen.queryByText('中英对照')).toBeNull();
  expect(screen.queryByRole('textbox', { name: '中英对照提示词' })).toBeNull();
  expect(screen.queryByText('参考图')).toBeNull();
  // 原地改名：Esc 还原，回车确认草稿。
  fireEvent.click(screen.getByRole('button', { name: '编辑名称' }));
  const titleInput = screen.getByRole('textbox', { name: '形象名称' }) as HTMLInputElement;
  fireEvent.change(titleInput, { target: { value: '临时取消' } });
  fireEvent.keyDown(titleInput, { key: 'Escape' });
  expect(screen.queryByRole('textbox', { name: '形象名称' })).toBeNull();
  expect(screen.getByRole('complementary', { name: entry.name })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '编辑名称' }));
  const renameInput = screen.getByRole('textbox', { name: '形象名称' }) as HTMLInputElement;
  fireEvent.change(renameInput, { target: { value: '新名字' } });
  fireEvent.keyDown(renameInput, { key: 'Enter' });
  fireEvent.blur(renameInput);
  expect(screen.getByRole('complementary', { name: '新名字' })).toBeTruthy();
  // 修改提示词与备注。
  fireEvent.change(prompt, { target: { value: 'watercolor, paper texture' } });
  fireEvent.change(screen.getByRole('textbox', { name: '备注' }), { target: { value: '更新备注' } });
  // 打开文件夹胶囊浮层多选「动作」，关闭后胶囊显示「人物 +1」。
  fireEvent.click(folderPill);
  const folderDialog = await screen.findByRole('dialog', { name: '选择文件夹' });
  expect(folderDialog.querySelectorAll('input[type="checkbox"]')).toHaveLength(2);
  fireEvent.click(screen.getByRole('checkbox', { name: '动作' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: '选择文件夹' })).toBeNull();
  expect(screen.getByRole('button', { name: '人物 +1' }).getAttribute('title')).toBe('人物、动作');
  // 此时保存按钮高亮翠绿并保存完整更新。
  const dirtySave = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement;
  expect(dirtySave.disabled).toBe(false);
  expect(dirtySave.className).toContain('emerald');
  fireEvent.click(dirtySave);
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][1]).toMatchObject({
    name: '新名字',
    basePrompt: 'watercolor, paper texture',
    description: '更新备注',
    negativePrompt: 'lowres',
    tags: ['旧标签'],
    params: {
      seed: 42,
      _promptLibraryPurposes: [],
      _promptLibraryDirectoryIds: ['person-appearance', 'person-pose'],
      _promptLibrary: { bilingual: '银发', references: [] },
    },
  });
  await waitFor(() => {
    const btn = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });
  // 打开用途胶囊浮层，可显式指定多个用途并出现「恢复默认」，胶囊呈现主题描边。
  fireEvent.click(screen.getByRole('button', { name: '外貌与设定 +1' }));
  expect(await screen.findByRole('dialog', { name: '用途' })).toBeTruthy();
  expect(screen.getByText('跟随文件夹')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '恢复默认' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '服饰穿搭' }));
  fireEvent.click(screen.getByRole('button', { name: '光影与氛围' }));
  expect(screen.getByText('已单独指定')).toBeTruthy();
  expect(screen.getByRole('button', { name: '恢复默认' })).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  const explicitPurposePill = screen.getByRole('button', { name: '服饰穿搭 +1' });
  expect(explicitPurposePill.className).toContain('border-indigo-300');
  expect(explicitPurposePill.getAttribute('title')).toBe('已单独指定：服饰穿搭、光影与氛围');
  // 再次打开并恢复默认回到继承态。
  fireEvent.click(explicitPurposePill);
  fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));
  expect(screen.getByText('跟随文件夹')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  // 溢出菜单包含封面维护与删除。
  fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  expect(await screen.findByRole('button', { name: '重新生成封面' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '从历史选图' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '清除封面' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '删除' })).toBeTruthy();
});

it('侧栏多文件夹与未归类切换统一走标题下胶囊浮层，保存写回最新归属', async () => {
  const directories = {
    revision: 1,
    nodes: Array.from({ length: 10 }, (_, index) => ({
      id: `folder-${index + 1}`,
      parentId: null,
      name: `分类${index + 1}`,
    })),
  };
  const entry = {
    ...chains[0],
    params: { _promptLibraryDirectoryIds: ['folder-2'] },
  } as unknown as PromptChain;
  const save = vi.fn().mockResolvedValue(undefined);
  render(
    <PromptLibraryContext.Provider value={{ chains: [entry], directories, save: vi.fn() }}>
      <libraries.PromptLibraryEntryEditor
        panel
        entry={entry}
        chains={[entry]}
        onClose={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        notify={vi.fn()}
        onUpdateChain={save}
      />
    </PromptLibraryContext.Provider>,
  );
  // 默认标题下仅显示「分类2」和「未标记」两枚胶囊，正文无按钮墙。
  const folderPill = screen.getByRole('button', { name: '分类2' });
  expect(folderPill.closest('header')).toBeTruthy();
  expect(screen.getByRole('button', { name: '未标记' }).closest('header')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '分类1' })).toBeNull();
  expect(screen.queryByRole('button', { name: '分类10' })).toBeNull();
  // 打开文件夹浮层取消「分类2」并勾选「分类10」。
  fireEvent.click(folderPill);
  expect(await screen.findByRole('dialog', { name: '选择文件夹' })).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: '分类2' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  const unclassifiedPill = screen.getByRole('button', { name: '未归类' });
  fireEvent.click(unclassifiedPill);
  fireEvent.click(await screen.findByRole('checkbox', { name: '分类10' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.getByRole('button', { name: '分类10' }).closest('header')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][1]).toMatchObject({
    params: { _promptLibraryDirectoryIds: ['folder-10'] },
  });
});

it('侧栏无封面空辅助字段时不占位，可点轻触发按钮展开负面提示词与备注', () => {
  const bare = {
    ...chains[0],
    description: '',
    negativePrompt: '',
    previewImage: '',
    params: {},
  } as unknown as PromptChain;
  render(
    <libraries.PromptLibraryEntryEditor
      panel
      entry={bare}
      chains={[bare]}
      onClose={vi.fn()}
      onCreate={vi.fn()}
      onDelete={vi.fn()}
      onUpdateChain={vi.fn()}
      notify={vi.fn()}
    />,
  );
  expect(screen.queryByText('暂无封面')).toBeNull();
  expect(screen.queryByText('中英对照')).toBeNull();
  expect(screen.queryByText('参考图')).toBeNull();
  expect(screen.queryByRole('combobox', { name: '负面提示词' })).toBeNull();
  expect(screen.queryByRole('textbox', { name: '备注' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '负面提示词' }));
  fireEvent.click(screen.getByRole('button', { name: '备注' }));
  expect(screen.getByRole('combobox', { name: '负面提示词' })).toBeTruthy();
  expect(screen.getByRole('textbox', { name: '备注' })).toBeTruthy();
  // 溢出菜单在无封面时不显示「清除封面」，改为显示「生成封面」。
  fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  expect(screen.getByRole('button', { name: '生成封面' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '清除封面' })).toBeNull();
});

it.each([390, 1280])('详情菜单的封面生成设置只保存配置，保留提示词草稿（宽度 %i）', async width => {
  vi.spyOn(tagDictionary, 'searchTagDictionary').mockResolvedValue([]);
  const save = vi.spyOn(coverApi, 'savePromptLibraryCoverTemplate').mockResolvedValue();
  vi.spyOn(coverApi, 'getPromptLibraryCoverTemplate').mockResolvedValue(null);
  vi.spyOn(naiRuntime, 'getNaiRuntimeConfig').mockResolvedValue(naiRuntime.DEFAULT_NAI_RUNTIME);
  const generate = vi.spyOn(coverGeneration, 'beginPromptLibraryCoverGeneration');
  vi.stubGlobal('innerWidth', width);
  try {
    render(<libraries.PromptLibraryEntryEditor panel {...props()} entry={chains[0]} onClose={vi.fn()} />);
    const prompt = screen.getByRole('combobox', { name: '英文提示词' });
    fireEvent.change(prompt, { target: { value: 'edited prompt' } });
    fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
    const menu = await screen.findByRole('dialog', { name: '更多操作' });
    fireEvent.click(within(menu).getByRole('button', { name: '封面生成设置' }));
    const settings = await screen.findByRole('dialog', { name: '封面生成设置' });
    expect(screen.queryByRole('dialog', { name: '更多操作' })).toBeNull();
    const button = within(settings).getByRole('button', { name: '保存配置' });
    await waitFor(() => expect(button).toHaveProperty('disabled', false));
    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '封面生成设置' })).toBeNull());
    expect(save).toHaveBeenCalledOnce();
    expect(generate).not.toHaveBeenCalled();
    expect(prompt).toHaveProperty('value', 'edited prompt');
  } finally { vi.unstubAllGlobals(); }
});

it('就地编辑切换条目先处理未保存内容；取消与保存失败保留草稿', async () => {
  const save = vi.fn().mockRejectedValueOnce(new Error('synthetic failure')).mockResolvedValue(undefined);
  const use = vi.fn();
  function Harness() {
    const [items, setItems] = React.useState(chains);
    return (
      <PromptLibraryBrowser
        chains={items}
        toolbarSlot={null}
        onUse={use}
        onOpen={vi.fn()}
        notify={vi.fn()}
        renderEntryEditor={(entry, controls) => (
          <libraries.PromptLibraryEntryEditor
            panel
            entry={entry}
            chains={items}
            onClose={controls.onClose}
            panelActionsRef={controls.actionsRef}
            onCreate={vi.fn()}
            onDelete={vi.fn()}
            notify={vi.fn()}
            onUpdateChain={async (id, updates) => {
              await save(id, updates);
              setItems(previous => previous.map(item => (item.id === id ? { ...item, ...updates } : item)));
            }}
          />
        )}
      />
    );
  }
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: '查看形象甲' }));
  fireEvent.change(screen.getByRole('combobox', { name: '英文提示词' }), { target: { value: 'unsaved' } });
  fireEvent.click(screen.getByRole('button', { name: '查看雨夜' }));
  fireEvent.click(await screen.findByRole('button', { name: '取消' }));
  expect((screen.getByRole('combobox', { name: '英文提示词' }) as HTMLTextAreaElement).value).toBe('unsaved');
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(use).not.toHaveBeenCalled();
  await waitFor(() => expect((screen.getByRole('button', { name: '保存' }) as HTMLButtonElement).disabled).toBe(false));
  expect((screen.getByRole('combobox', { name: '英文提示词' }) as HTMLTextAreaElement).value).toBe('unsaved');
  fireEvent.click(screen.getByRole('button', { name: '查看雨夜' }));
  fireEvent.click(await screen.findByRole('button', { name: '保存并离开' }));
  await screen.findByRole('complementary', { name: '雨夜' });
  expect(save).toHaveBeenCalledTimes(2);
  expect((screen.getByRole('combobox', { name: '英文提示词' }) as HTMLTextAreaElement).value).toBe('rainy_street');
});

it('侧栏详情默认收起逐词翻译芯片并旁置翻译入口，点击折叠条展开、点击翻译触发补译并展开', async () => {
  const lookup = vi.spyOn(tagTranslations, 'resolvePromptTranslations').mockImplementation(async tokens =>
    tokens.map(token => token.lookupTag === 'silver hair'
      ? { ...token, chinese: '银发', source: 'dictionary' as const }
      : { ...token, source: 'missing' as const }),
  );
  const translate = vi.spyOn(tagTranslations, 'translateMissingPromptTags').mockResolvedValue([] as never);
  try {
    const entry = {
      ...chains[0],
      basePrompt: 'silver_hair, custom_glow',
      negativePrompt: 'weird_artifact',
      params: {},
    } as unknown as PromptChain;
    render(
      <libraries.PromptLibraryEntryEditor
        panel
        entry={entry}
        chains={[entry]}
        onClose={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        onUpdateChain={vi.fn()}
        notify={vi.fn()}
      />,
    );
    const toggles = await screen.findAllByRole('button', { name: /Tag 翻译/ });
    expect(toggles).toHaveLength(2);
    expect(toggles[0].getAttribute('aria-expanded')).toBe('false');
    expect(toggles[1].getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('银发')).toBeNull();
    // 正面与负面均可直接从折叠条旁触发翻译（等词典防抖查回 silver_hair 后均为 1 个缺失项）
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /翻译缺失项 1/ })).toHaveLength(2);
    });
    const translateBtns = screen.getAllByRole('button', { name: /翻译缺失项 1/ });
    // 手动展开正面芯片
    fireEvent.click(toggles[0]);
    expect(toggles[0].getAttribute('aria-expanded')).toBe('true');
    await screen.findByText('银发');
    expect(screen.getAllByRole('button', { name: /翻译缺失项 1/ })).toHaveLength(2);
    // 点击负面翻译入口触发补译并自动展开负面芯片
    fireEvent.click(translateBtns[1]);
    await waitFor(() => expect(translate).toHaveBeenCalledTimes(1));
    expect(translate.mock.calls[0][0]).toEqual(['weird artifact']);
    expect(toggles[1].getAttribute('aria-expanded')).toBe('true');
  } finally {
    lookup.mockRestore();
    translate.mockRestore();
  }
});

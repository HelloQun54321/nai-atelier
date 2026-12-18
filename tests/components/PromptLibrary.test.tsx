// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render as renderView, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PromptLibraryBrowser } from '../../components/PromptLibraryBrowser';
import * as libraries from '../../components/PromptLibrary';
import type { PromptChain } from '../../types';
import { PromptLibraryContext } from '../../components/PromptLibraryAccess';
import { ConfirmDialogProvider } from '../../components/ConfirmDialog';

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
    const name = screen.getByRole('textbox', { name: kind === 'general' ? '片段名称' : '形象名称' });
    expect((name as HTMLInputElement).value).toBe(entry.name);
    fireEvent.change(name, { target: { value: '修改后的名称' } });
    fireEvent.click(screen.getByText('用途'));
    // 10 个用途芯片直接平铺，无需再次展开分组，也不重复渲染 legend。
    expect(screen.queryByText('用途 Tag')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '外貌与设定' }));
    fireEvent.click(screen.getByRole('button', { name: '表情神态' }));
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(p.onUpdateChain).toHaveBeenCalledWith(entry.id, expect.objectContaining({
      name: '修改后的名称',
      basePrompt: 'silver_hair',
      negativePrompt: 'blur',
      tags: ['旧自由标签'],
      params: expect.objectContaining({ seed: 42, _promptLibraryPurposes: ['appearance', 'expression'], _promptLibrary: { bilingual: '银发', references: [] } }),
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

it('片段详情直接编辑，封面位于名称和正文前；未修改时保存为中性禁用态，修改后高亮并原位保存', async () => {
  const entry = {
    ...chains[0],
    description: '纸张效果',
    previewImage: '/synthetic/cover.png',
    negativePrompt: 'lowres',
    params: { seed: 42, _promptLibraryPurposes: ['style'], _promptLibrary: { bilingual: '银发', references: [] } },
    tags: ['旧标签'],
  } as unknown as PromptChain;
  const save = vi.fn();
  function Harness() {
    const [items, setItems] = React.useState([entry]);
    return (
      <libraries.PromptLibraryEntryEditor
        panel
        entry={items[0]}
        chains={items}
        onClose={vi.fn()}
        onCreate={vi.fn()}
        onDelete={vi.fn()}
        notify={vi.fn()}
        onUpdateChain={async (id, updates) => {
          save(id, updates);
          setItems(previous => previous.map(item => (item.id === id ? { ...item, ...updates } : item)));
        }}
      />
    );
  }
  render(<Harness />);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('button', { name: '编辑' })).toBeNull();
  const initialSave = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement;
  expect(initialSave.disabled).toBe(true);
  expect(initialSave.getAttribute('data-tone')).toBe('neutral');
  const prompt = screen.getByRole('combobox', { name: '英文提示词' });
  const cover = screen.getByRole('button', { name: '查看封面原图' });
  expect(cover.compareDocumentPosition(screen.getByRole('textbox', { name: '形象名称' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(cover.compareDocumentPosition(prompt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(prompt.closest('fieldset')?.className).not.toContain('lg:grid-cols');
  // 权重工具栏默认收起，未翻译 Tag 芯片不显示「待翻译」占位。
  expect(screen.queryByRole('button', { name: '添加权重' })).toBeNull();
  expect(screen.queryByText('待翻译')).toBeNull();
  fireEvent.change(prompt, { target: { value: 'watercolor, paper texture' } });
  fireEvent.change(screen.getByRole('textbox', { name: '备注' }), { target: { value: '更新备注' } });
  expect(screen.getByRole('button', { name: '保存' }).getAttribute('data-tone')).toBe('save');
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][1]).toMatchObject({
    basePrompt: 'watercolor, paper texture',
    description: '更新备注',
    negativePrompt: 'lowres',
    tags: ['旧标签'],
    params: { seed: 42, _promptLibraryPurposes: ['style'] },
  });
  expect(screen.getByRole('complementary', { name: entry.name })).toBeTruthy();
  await waitFor(() => {
    const btn = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('data-tone')).toBe('neutral');
  });
  fireEvent.change(prompt, { target: { value: 'latest prompt' } });
  expect(screen.queryByRole('button', { name: '使用' })).toBeNull();
  expect(screen.queryByRole('button', { name: '保存并使用' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[1][1].basePrompt).toBe('latest prompt');
  expect(screen.getByRole('complementary', { name: entry.name })).toBeTruthy();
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

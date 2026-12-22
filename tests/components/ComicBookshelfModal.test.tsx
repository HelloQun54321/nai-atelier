// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ComicBookshelfModal } from '../../components/comic/ComicBookshelfModal';
import { buildDefaultComicBookSpec, createComicBook } from '../../services/comic/comicBookshelf';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import type { ComicCreationMode } from '../../services/comic/comicTypes';

const makePage = (id: string, title: string, creationMode: ComicCreationMode = 'manual') => {
  const page = createInitialComicDraft('classic-4-121');
  page.id = id;
  page.title = title;
  page.creationMode = creationMode;
  return page;
};

const makeBooks = () => {
  const manualSpec = buildDefaultComicBookSpec('manga-portrait');
  const aiSpec = { ...buildDefaultComicBookSpec('manga-portrait'), creationMode: 'ai-page' as const };
  const bookA = createComicBook('雨夜车站', [
    makePage('page-1', '第一页', 'manual'),
    makePage('page-2', '第二页', 'ai-page'),
    makePage('page-3', '第三页', 'manual'),
  ], { id: 'book-a', spec: manualSpec });
  const bookB = createComicBook('星海日常', [
    makePage('page-4', '手动页', 'manual'),
  ], { id: 'book-b', spec: aiSpec });
  return { bookA, bookB };
};

const renderModal = (overrides: Partial<React.ComponentProps<typeof ComicBookshelfModal>> = {}) => {
  const { bookA, bookB } = makeBooks();
  const props = {
    open: true,
    books: [bookA, bookB],
    activeBookId: bookA.id,
    activePageId: 'page-1',
    syncedToServer: true,
    exportingZip: false,
    zipProgressText: '',
    onClose: vi.fn(),
    onSelectBook: vi.fn(),
    onSelectPage: vi.fn(),
    onCreateBook: vi.fn(),
    onOpenCreateBook: vi.fn(),
    onOpenBookSpec: vi.fn(),
    onRenameBook: vi.fn(),
    onDeleteBook: vi.fn(),
    onAddPage: vi.fn(),
    onOpenInsertPage: vi.fn(),
    onDuplicatePage: vi.fn(),
    onDeletePage: vi.fn(),
    onReorderPage: vi.fn(),
    onExportBookZip: vi.fn(),
    onExportBookProject: vi.fn(),
    onImportBookProject: vi.fn(),
    ...overrides,
  };
  const utils = render(<ComicBookshelfModal {...props} />);
  return { ...utils, props, bookA, bookB };
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ComicBookshelfModal 书架层级与页卡体验', () => {
  it('顶栏只承载工程导入/导出，连续阅读与打包导出 ZIP 归入当前作品操作区且主按钮为新增一页', () => {
    const { props, bookA } = renderModal();
    const topbar = document.querySelector<HTMLElement>('[data-region="shelf-topbar"]');
    expect(topbar).toBeTruthy();
    expect(within(topbar!).getByRole('button', { name: '导入工程' })).toBeTruthy();
    expect(within(topbar!).getByRole('button', { name: '导出工程' })).toBeTruthy();
    expect(within(topbar!).getByRole('button', { name: '关闭书架' })).toBeTruthy();
    expect(within(topbar!).queryByRole('button', { name: /连续阅读/ })).toBeNull();
    expect(within(topbar!).queryByRole('button', { name: /打包导出 ZIP/ })).toBeNull();
    expect(within(topbar!).queryByRole('button', { name: '新增一页' })).toBeNull();
    expect(within(topbar!).getAllByRole('button')).toHaveLength(3);

    const bookActions = document.querySelector<HTMLElement>('[data-region="book-actions"]');
    expect(bookActions).toBeTruthy();
    expect(within(bookActions!).getByRole('button', { name: '连续阅读' }).getAttribute('data-tone')).toBe('neutral');
    const zipButton = within(bookActions!).getByRole('button', { name: '打包导出 ZIP' });
    expect(zipButton.getAttribute('data-tone')).toBe('neutral');
    expect(within(bookActions!).getByRole('button', { name: '导入插页' })).toBeTruthy();
    expect(within(bookActions!).getByRole('button', { name: '作品规格' })).toBeTruthy();
    expect(within(bookActions!).getByRole('button', { name: '新增一页' }).getAttribute('data-tone')).toBe('primary');

    fireEvent.click(zipButton);
    expect(props.onExportBookZip).toHaveBeenCalledWith(bookA);
    expect(screen.queryByText('整话连续阅读')).toBeNull();
    expect(screen.queryByText('整话打包导出 ZIP')).toBeNull();
  });

  it('左侧作品书架展示封面缩略图并统一使用作品术语', () => {
    renderModal({ conflictBookId: 'book-a' });
    expect(screen.getByText('作品 (2)')).toBeTruthy();
    expect(screen.queryByText('作品 / 话')).toBeNull();
    expect(screen.getByRole('button', { name: /新建作品/ })).toBeTruthy();

    const bookAButton = screen.getByRole('button', { name: /^雨夜车站/ });
    expect(bookAButton.querySelector('svg, img')).toBeTruthy();
    expect(within(bookAButton).getByText('共 3 页')).toBeTruthy();
    expect(within(bookAButton).getByText('版本冲突')).toBeTruthy();

    const bookBButton = screen.getByRole('button', { name: /^星海日常/ });
    expect(bookBButton.querySelector('svg, img')).toBeTruthy();
    expect(within(bookBButton).getByText('共 1 页')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重命名作品 星海日常' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '删除作品 星海日常' })).toBeTruthy();
  });

  it('同模式页卡不渲染手动逐格角标，异模式页卡显示例外角标且不渲染压图当前编辑胶囊', () => {
    const { props, bookB, rerender } = renderModal();
    expect(screen.queryByText('手动逐格')).toBeNull();
    expect(screen.queryByText('逐格')).toBeNull();
    expect(screen.getAllByText('AI 整页')).toHaveLength(1);
    expect(screen.queryByText('当前编辑')).toBeNull();

    // 默认 AI 整页的作品中，手动页改为显示「逐格」例外角标
    rerender(<ComicBookshelfModal {...props} activeBookId={bookB.id} activePageId="page-4" />);
    expect(screen.getAllByText('逐格')).toHaveLength(1);
    expect(screen.queryByText('AI 整页')).toBeNull();
    expect(screen.queryByText('当前编辑')).toBeNull();
  });

  it('网格末尾虚线新增一页尾卡可触发新增页，首末页排序箭头正确禁用', () => {
    const { props } = renderModal();
    const addPageButtons = screen.getAllByRole('button', { name: '新增一页' });
    expect(addPageButtons).toHaveLength(2);
    const tailCard = addPageButtons.find(button => button.className.includes('border-dashed'));
    expect(tailCard).toBeTruthy();
    expect(tailCard!.parentElement?.lastElementChild).toBe(tailCard);

    fireEvent.click(tailCard!);
    expect(props.onAddPage).toHaveBeenCalledTimes(1);
    expect(props.onAddPage).toHaveBeenCalledWith('book-a');

    expect((screen.getByRole('button', { name: '前移第 1 页' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '后移第 1 页' }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: '前移第 3 页' }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: '后移第 3 页' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '后移第 1 页' }));
    expect(props.onReorderPage).toHaveBeenCalledWith('book-a', 0, 1);
  });
});

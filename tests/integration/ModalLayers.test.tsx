// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { isTopmostModal } from '../../components/useModalA11y';
import { ImageTaggerPanel } from '../../components/ImageTaggerPanel';
import { HistoryImagePicker } from '../../components/HistoryImagePicker';
import { InspirationImagePicker } from '../../components/InspirationImagePicker';

// 只读合成资料，不接触本地图片、编码或生成接口。
vi.mock('../../components/ConfirmDialog', () => ({ useConfirmDialog: () => vi.fn(async () => false) }));

vi.mock('../../services/imageTaggerService', () => ({ imageTaggerService: { getStatus: async () => ({ downloaded: false }) } }));
vi.mock('../../services/localHistory', () => ({ localHistory: { getPage: async () => ({ items: [], count: 0 }), subscribe: () => () => {} } }));
vi.mock('../../services/dbService', () => ({ db: { getAllInspirations: async () => [], getInspirationBoards: async () => [] } }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const cases: Array<[string, () => React.ReactElement]> = [
  ['自由实验室反推', () => <ImageTaggerPanel open onClose={vi.fn()} onInsert={vi.fn()} notify={vi.fn()} />],
  ['预设工作台反推', () => <ImageTaggerPanel contextual open onClose={vi.fn()} onInsert={vi.fn()} notify={vi.fn()} />],
  ['历史图片选择器', () => <HistoryImagePicker open onClose={vi.fn()} onSelect={vi.fn()} />],
  ['灵感图片选择器', () => <InspirationImagePicker open onClose={vi.fn()} onSelect={vi.fn()} />],
];

it.each(cases)('%s 弹窗脱离工作区裁剪，继承安全模式且不阻断应用事件', async (_name, component) => {
  for (const [width, classes] of [[1280, 'agent-stage'], [390, 'agent-stage safe-mode safe-mode-hide-titles dark']] as const) {
    vi.stubGlobal('innerWidth', width);
    const capture = vi.fn();
    const view = render(<div className={classes} onClickCapture={capture}>
      <aside className="relative z-40">侧边栏</aside>
      <main className="relative isolate overflow-hidden">{component()}</main>
      <nav className="fixed z-50">底部导航</nav><button className="fixed z-[950]">Agent</button>
    </div>);
    const dialog = await screen.findByRole('dialog');
    expect(isTopmostModal(dialog)).toBe(true);
    expect(dialog.closest('main')).toBeNull();
    expect(dialog.closest('.safe-mode') !== null).toBe(width === 390);
    capture.mockClear();
    fireEvent.click(dialog);
    expect(capture).toHaveBeenCalledOnce();
    view.unmount();
    expect(screen.queryByRole('dialog')).toBeNull();
  }
});

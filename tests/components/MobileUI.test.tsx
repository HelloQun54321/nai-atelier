// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MobileOverflowMenu, useMobileHistoryLayer } from '../../components/MobileUI';
import { ImageActivityContext } from '../../components/SmartImage';
import { markAppUpdateSeen, resetAppUpdateNoticeForTest, UPDATE_NOTICE_STORAGE_KEY } from '../../services/appUpdateNotifier';

const Layer = ({ name, open, onClose }: { name: string; open: boolean; onClose: () => void }) => {
  const close = useMobileHistoryLayer(open, onClose, name);
  return open ? <button onClick={close}>{name}</button> : null;
};
const returnTo = (state: unknown) => {
  window.history.replaceState(state, '');
  fireEvent(window, new PopStateEvent('popstate', { state }));
};
beforeEach(() => {
  window.history.replaceState({ source: 'synthetic' }, '');
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
  vi.spyOn(window.history, 'back').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState({}, ''); });

it.each([true, false])('手机更多菜单退出自己的返回层后只打开一次全局设置，有本页操作 %s', async hasActions => {
  const parent = { __naiMobileLayer: 'parent', __naiMobileLayers: ['parent'] };
  window.history.replaceState(parent, '');
  const local = vi.fn();
  const open = vi.fn();
  window.addEventListener('nai-open-global-settings', open);
  try {
    render(<MobileOverflowMenu items={hasActions ? [{ label: '画师库设置', onClick: local }] : []} />);
    fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
    expect(Boolean(screen.queryByRole('button', { name: '画师库设置' }))).toBe(hasActions);
    expect(window.history.state.__naiMobileLayer).toMatch(/^sheet-/);
    const settings = screen.getByRole('button', { name: '全局设置' });
    fireEvent.click(settings);
    fireEvent.click(settings);
    expect(window.history.back).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
    returnTo(parent);
    await act(async () => {});
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(open).toHaveBeenCalledOnce();
    expect(open.mock.calls[0][0].detail.section).toBe('home');
    expect(local).not.toHaveBeenCalled();
    expect(window.history.back).toHaveBeenCalledOnce();
  } finally {
    window.removeEventListener('nai-open-global-settings', open);
  }
});

it('查看更新前后，手机全局设置的无障碍名称跟随未读版本变化', () => {
  localStorage.setItem(UPDATE_NOTICE_STORAGE_KEY, JSON.stringify({ channel: 'source', latestVersion: '99.0.0' }));
  resetAppUpdateNoticeForTest();
  try {
    render(<MobileOverflowMenu />);
    fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
    expect(screen.getByRole('button', { name: '全局设置（发现新版本 v99.0.0）' })).toBeTruthy();
    act(() => markAppUpdateSeen());
    expect(screen.getByRole('button', { name: '全局设置' })).toBeTruthy();
  } finally {
    localStorage.removeItem(UPDATE_NOTICE_STORAGE_KEY);
    act(() => resetAppUpdateNoticeForTest());
  }
});

it('从更多切换到本页弹层时先退出菜单，直接按返回不会重复执行上次操作', () => {
  const open = vi.fn();
  render(<MobileOverflowMenu items={[{ label: '画布与版式设置', onClick: open }]} />);
  fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  fireEvent.click(screen.getByRole('button', { name: '画布与版式设置' }));
  expect(open).not.toHaveBeenCalled();
  returnTo({});
  expect(open).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  returnTo({});
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(open).toHaveBeenCalledOnce();
});

it('手机导出保留本次点击的文件选择权限，菜单退出后不再重复调用', () => {
  const chooseDirectory = vi.fn();
  render(<MobileOverflowMenu items={[{ label: '导出 CSV', requiresUserGesture: true, onClick: chooseDirectory }]} />);
  fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  fireEvent.click(screen.getByRole('button', { name: '导出 CSV' }));
  expect(chooseDirectory).toHaveBeenCalledOnce();
  returnTo({});
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(chooseDirectory).toHaveBeenCalledOnce();
});

it('关闭回调身份稳定，仍使用最新作品的关闭处理', () => {
  vi.mocked(window.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
  const first = vi.fn(), latest = vi.fn();
  let close: () => void;
  const Harness = ({ handler }: { handler: () => void }) => { close = useMobileHistoryLayer(true, handler, 'stable'); return null; };
  const view = render(<Harness handler={first} />);
  const original = close!;
  view.rerender(<Harness handler={latest} />);
  expect(close!).toBe(original);
  act(() => close());
  expect(first).not.toHaveBeenCalled();
  expect(latest).toHaveBeenCalledOnce();
});

it('StrictMode 新挂载只登记一次，真实关闭仍只返回一次', async () => {
  const push = vi.spyOn(window.history, 'pushState');
  vi.mocked(window.history.back).mockImplementation(() => {
    setTimeout(() => returnTo({ source: 'synthetic' }), 0);
  });
  const Harness = () => {
    const [open, setOpen] = useState(true);
    return <Layer name="条件窗口" open={open} onClose={() => setOpen(false)} />;
  };
  render(<React.StrictMode><Harness /></React.StrictMode>);
  await act(() => new Promise(resolve => setTimeout(resolve, 20)));
  expect(screen.queryByRole('button', { name: '条件窗口' })).not.toBeNull();
  expect(push).toHaveBeenCalledOnce();
  expect(window.history.back).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '条件窗口' }));
  await act(() => new Promise(resolve => setTimeout(resolve, 20)));
  expect(screen.queryByRole('button')).toBeNull();
  expect(window.history.back).toHaveBeenCalledOnce();
});

it('StrictMode 条件窗口真正卸载时清理自己的历史层', async () => {
  const { unmount } = render(<React.StrictMode><Layer name="条件收录窗口" open onClose={vi.fn()} /></React.StrictMode>);
  expect(window.history.back).not.toHaveBeenCalled();
  unmount();
  await act(async () => {});
  expect(window.history.back).toHaveBeenCalledOnce();
});

it('保留窗口断开后立即重连不返回，真实隐藏仍清理一次', async () => {
  const draw = (mode: 'visible' | 'hidden') => <React.Activity mode={mode}><Layer name="保留窗口" open onClose={vi.fn()} /></React.Activity>;
  const view = render(draw('visible'));
  const marker = window.history.state.__naiMobileLayer;
  view.rerender(draw('hidden'));
  view.rerender(draw('visible'));
  await act(async () => {});
  expect(window.history.back).not.toHaveBeenCalled();
  expect(window.history.state.__naiMobileLayer).toBe(marker);
  view.rerender(draw('hidden'));
  await act(async () => {});
  expect(window.history.back).toHaveBeenCalledOnce();
});

it('父子窗口立即重连时不重复登记已在栈内的父子标记', async () => {
  const push = vi.spyOn(window.history, 'pushState');
  const draw = (mode: 'visible' | 'hidden') => <React.Activity mode={mode}>
    <Layer name="父窗口" open onClose={vi.fn()} /><Layer name="子窗口" open onClose={vi.fn()} />
  </React.Activity>;
  const view = render(draw('visible'));
  const original = window.history.state.__naiMobileLayers;
  expect(original).toHaveLength(2);
  view.rerender(draw('hidden'));
  view.rerender(draw('visible'));
  await act(async () => {});
  expect(window.history.state.__naiMobileLayers).toEqual(original);
  expect(push).toHaveBeenCalledTimes(2);
  expect(window.history.back).not.toHaveBeenCalled();
});

it('详情、子窗口及孙窗口按返回顺序逐层关闭，父层监听仍保留', () => {
  const push = vi.spyOn(window.history, 'pushState');
  const Harness = () => {
    const [open, setOpen] = useState([true, true, true]);
    return <>{['图库详情', '图片反推', '参考选择'].map((name, index) => <Layer key={name} name={name} open={open[index]} onClose={() => setOpen(previous => previous.map((value, item) => item === index ? false : value))} />)}</>;
  };
  render(<Harness />);
  const states = push.mock.calls.map(call => call[0]);
  expect(states).toHaveLength(3);
  expect(states[2].source).toBe('synthetic');
  fireEvent.click(screen.getByRole('button', { name: '参考选择' }));
  expect(window.history.back).toHaveBeenCalledOnce();
  returnTo(states[1]);
  expect(screen.queryByRole('button', { name: '参考选择' })).toBeNull();
  expect(screen.getByRole('button', { name: '图片反推' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '图库详情' })).toBeTruthy();
  returnTo(states[0]);
  expect(screen.queryByRole('button', { name: '图片反推' })).toBeNull();
  expect(screen.getByRole('button', { name: '图库详情' })).toBeTruthy();
  returnTo({ source: 'synthetic' });
  expect(screen.queryByRole('button')).toBeNull();
  expect(window.history.back).toHaveBeenCalledOnce();
});

it.each(['aitag-detail', 'pixiv-detail', 'danbooru-detail', 'history-detail', 'inspiration-detail'])('%s 保留在后台时不响应其他页面返回，重新激活后正常关闭', name => {
  const close = vi.fn();
  const draw = (active: boolean) => <ImageActivityContext.Provider value={active}><Layer name={name} open onClose={close} /></ImageActivityContext.Provider>;
  const { rerender } = render(draw(true));
  expect(window.history.state.__naiMobileLayer).toContain(name);
  rerender(draw(false));
  returnTo({ source: 'synthetic' });
  expect(close).not.toHaveBeenCalled();
  rerender(draw(true));
  returnTo({ source: 'synthetic' });
  expect(close).toHaveBeenCalledOnce();
});

it('桌面侧栏不添加移动端返回层', () => {
  vi.mocked(window.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
  const close = vi.fn();
  render(<Layer name="desktop" open onClose={close} />);
  expect(window.history.state).toEqual({ source: 'synthetic' });
  fireEvent.click(screen.getByRole('button', { name: 'desktop' }));
  expect(close).toHaveBeenCalledOnce();
  expect(window.history.back).not.toHaveBeenCalled();
});

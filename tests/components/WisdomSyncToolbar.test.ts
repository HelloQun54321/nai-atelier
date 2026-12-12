// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WisdomSyncSelection, WisdomSyncView } from '../../services/stChatu8Sync';
import { WisdomSyncToolbar } from '../../components/WisdomSyncToolbar';

const entry = { chainId: 'pending-a', requestId: 'request-a', status: 'pending' as const, requestedAt: 1, confirmedAt: 0, lastVerifiedAt: 0 };
const recordEntry = { chainId: 'rec-a', requestId: 'request-r', status: 'synced' as const, requestedAt: 1, confirmedAt: 2, lastVerifiedAt: 2 };
const selection = (overrides: Partial<WisdomSyncSelection> = {}): WisdomSyncSelection => {
  const available = overrides.available ?? new Set(['a', 'b']);
  return {
    target: 'st-chatu8', targetLabel: '智绘姬',
    open: true, view: 'pick', setView: vi.fn(), recordFilter: 'all', setRecordFilter: vi.fn(), selecting: true,
    busy: false, error: '', entries: new Map(), pending: [entry], records: [recordEntry], selected: new Set(['a']), available,
    selectable: overrides.selectable ?? available,
    savedCount: 1, lastSnapshotAt: 0, begin: vi.fn(), cancel: vi.fn(), toggle: vi.fn(), setFiltered: vi.fn(),
    invertFiltered: vi.fn(), clearSelection: vi.fn(),
    save: vi.fn(async () => {}), removeSelected: vi.fn(async () => {}), requeueSelected: vi.fn(async () => {}),
    load: vi.fn(async () => {}), actOnEntries: vi.fn(async () => {}), accepts: vi.fn(() => true), ...overrides,
  };
};

const openMenu = (target: '智绘姬' | '柏宝绘' = '智绘姬') => {
  const trigger = screen.getByRole('button', { name: new RegExp(`^${target}同步`) });
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
  return within(screen.getByRole('dialog', { name: `${target}同步` }));
};

afterEach(cleanup);

describe('智绘姬 / 柏宝绘单顶栏同步菜单', () => {
  it.each<WisdomSyncView>(['pick', 'pending', 'records'])('%s 视图收进顶栏弹出面板且全部提供多选范围按钮', view => {
    render(React.createElement(WisdomSyncToolbar, { sync: selection({ view }), filteredIds: ['a', 'b'] }));
    expect(screen.queryByRole('toolbar')).toBeNull();
    const group = screen.getByRole('group', { name: '智绘姬同步操作' });
    expect(within(group).getByRole('button', { name: '退出同步' })).toBeTruthy();

    const menu = openMenu();
    for (const tab of menu.getAllByRole('tab')) {
      const label = tab.textContent || '';
      const expectedSelected =
        (view === 'pick' && label.includes('挑选'))
        || (view === 'pending' && label.includes('待同步'))
        || (view === 'records' && label.includes('记录'));
      expect(tab.getAttribute('aria-selected')).toBe(String(expectedSelected));
    }
    expect(menu.getByRole('group', { name: '选择范围' })).toBeTruthy();
    if (view === 'records') {
      expect(menu.getByRole('group', { name: '记录状态' })).toBeTruthy();
    }
  });

  it('挑选视图支持全选、反选、清空与加入待同步；没有可操作结果时禁用', () => {
    const sync = selection({ selected: new Set(['a', 'outside']), available: new Set(['a', 'b', 'outside']) });
    const view = render(React.createElement(WisdomSyncToolbar, { sync, filteredIds: ['a', 'b', 'unsupported'] }));
    const menu = openMenu();
    fireEvent.click(menu.getByRole('button', { name: '全选筛选结果' }));
    expect(sync.setFiltered).toHaveBeenLastCalledWith(['a', 'b', 'unsupported'], true);
    fireEvent.click(menu.getByRole('button', { name: '反选筛选结果' }));
    expect(sync.invertFiltered).toHaveBeenLastCalledWith(['a', 'b', 'unsupported']);
    fireEvent.click(menu.getByRole('button', { name: '清空选择' }));
    expect(sync.clearSelection).toHaveBeenCalledOnce();
    fireEvent.click(menu.getByRole('button', { name: /加入待同步/ }));
    expect(sync.save).toHaveBeenCalledOnce();

    view.rerender(React.createElement(WisdomSyncToolbar, { sync: { ...sync, selected: new Set<string>() }, filteredIds: ['unsupported'] }));
    expect(menu.getByRole('button', { name: '全选筛选结果' }).hasAttribute('disabled')).toBe(true);
    expect(menu.getByRole('button', { name: '反选筛选结果' }).hasAttribute('disabled')).toBe(true);
    expect(menu.getByRole('button', { name: '清空选择' }).hasAttribute('disabled')).toBe(true);
    expect(menu.getByRole('button', { name: /加入待同步/ }).hasAttribute('disabled')).toBe(true);
  });

  it('核对中禁用提交和批量操作，退出与视图切换仍可使用；错误才占用提示行', () => {
    const sync = selection({ busy: true, error: '连接暂时不可用' });
    const view = render(React.createElement(WisdomSyncToolbar, { sync, filteredIds: ['a', 'b'] }));
    const menu = openMenu();
    for (const pattern of [/^全选筛选结果$/, /^反选筛选结果$/, /^清空选择$/, /加入待同步/]) {
      expect(menu.getByRole('button', { name: pattern }).hasAttribute('disabled')).toBe(true);
    }
    fireEvent.click(menu.getByRole('tab', { name: /记录/ }));
    expect(sync.setView).toHaveBeenCalledWith('records');
    expect(menu.getByRole('alert').textContent).toContain('连接暂时不可用');
    view.rerender(React.createElement(WisdomSyncToolbar, { sync: { ...sync, busy: false, error: '' }, filteredIds: ['a', 'b'] }));
    expect(menu.queryByRole('alert')).toBeNull();
    expect(sync.load).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '退出同步' }));
    expect(sync.cancel).toHaveBeenCalledOnce();
  });

  it('待同步支持批量移出已选与全部移出；记录视图支持批量重新加入已选与状态筛选', () => {
    const onSwitchTarget = vi.fn();
    const sync = selection({ view: 'pending', selected: new Set(['pending-a']), selectable: new Set(['pending-a']) });
    const view = render(React.createElement(WisdomSyncToolbar, {
      sync,
      filteredIds: ['pending-a'],
      availableTargets: ['st-chatu8', 'st-baibai'],
      onSwitchTarget,
    }));
    const menu = openMenu();
    const switcher = menu.getByRole('group', { name: '切换同步目标' });
    fireEvent.click(within(switcher).getByRole('button', { name: '柏宝绘' }));
    expect(onSwitchTarget).toHaveBeenCalledWith('st-baibai');

    fireEvent.click(menu.getByRole('button', { name: /移出已选/ }));
    expect(sync.removeSelected).toHaveBeenCalledOnce();
    fireEvent.click(menu.getByRole('button', { name: '全部移出待同步' }));
    expect(sync.actOnEntries).toHaveBeenCalledWith('remove', ['pending-a']);

    view.rerender(React.createElement(WisdomSyncToolbar, {
      sync: { ...sync, view: 'records', selected: new Set(['rec-a']), selectable: new Set(['rec-a']), lastSnapshotAt: 1 },
      filteredIds: ['rec-a'],
    }));
    const statusFilter = menu.getByRole('group', { name: '记录状态' });
    fireEvent.click(within(statusFilter).getByRole('button', { name: '已移除' }));
    expect(sync.setRecordFilter).toHaveBeenCalledWith('removed');
    fireEvent.click(menu.getByRole('button', { name: /重新加入已选/ }));
    expect(sync.requeueSelected).toHaveBeenCalledOnce();
    expect(menu.getByText(/最近完整核对/)).toBeTruthy();
  });
});

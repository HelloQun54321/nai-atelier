// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LabEditorTabs } from '../../components/LabEditorTabs';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const threeOptions = [['global', '全局'], ['character', '角色'], ['params', '参数']] as const;
const fourOptions = [...threeOptions, ['references', '参考'] as const] as const;
const Harness = ({ options = threeOptions, withHeaderSlot = false }: { options?: readonly (readonly [string, string])[]; withHeaderSlot?: boolean }) => {
  const [value, setValue] = useState('global');
  return <div className={withHeaderSlot ? 'chain-editor-workspace' : undefined}>
    {withHeaderSlot && (
      <div className="workspace-chrome">
        <header className="chain-editor-header">
          <div className="lab-header-tabs-slot" data-testid="header-slot" />
        </header>
      </div>
    )}
    <LabEditorTabs value={value} options={options} onChange={setValue} />
    <div className="chain-editor-body">
      <div className="chain-editor-main">
        <textarea aria-label="全局草稿" hidden={value !== 'global'} defaultValue="保留的提示词" />
        <div hidden={value !== 'character'}>角色编辑</div>
        <div hidden={value !== 'params'}>参数编辑</div>
        <div hidden={value !== 'references'}>参考编辑</div>
      </div>
      <div data-testid="preview">当前作品</div>
    </div>
  </div>;
};

it('桌面顶栏存在内联槽位时，分区导航直接内联进顶栏且保留各分区独立滚动', () => {
  const { container } = render(<Harness options={fourOptions} withHeaderSlot />);
  const slot = screen.getByTestId('header-slot');
  const nav = screen.getByRole('tablist', { name: '编辑分区' });
  expect(slot.contains(nav)).toBe(true);
  expect(nav.dataset.inlineHeader).toBe('true');
  expect(container.querySelector<HTMLElement>('.chain-editor-workspace')?.dataset.labTabsInline).toBe('true');

  const body = container.querySelector<HTMLElement>('.chain-editor-body')!;
  const main = container.querySelector<HTMLElement>('.chain-editor-main')!;
  main.scrollTop = 420; body.scrollTop = 180;
  fireEvent.click(screen.getByRole('tab', { name: '参考' }));
  expect(main.scrollTop).toBe(0); expect(body.scrollTop).toBe(0);
  main.scrollTop = 90; body.scrollTop = 40;
  fireEvent.click(screen.getByRole('tab', { name: '全局' }));
  expect(main.scrollTop).toBe(420); expect(body.scrollTop).toBe(180);
  fireEvent.click(screen.getByRole('tab', { name: '参考' }));
  expect(main.scrollTop).toBe(90); expect(body.scrollTop).toBe(40);
});

it.each([3, 4])('无顶栏内联槽位（窄屏/手机）时回落为独立等宽分区栏并保留滚动', count => {
  const { container } = render(<Harness options={count === 4 ? fourOptions : threeOptions} />);
  const destination = count === 4 ? '参考' : '参数';
  const nav = screen.getByRole('tablist', { name: '编辑分区' });
  expect(nav.dataset.inlineHeader).toBeUndefined();
  expect(nav.style.gridTemplateColumns).toBe(`repeat(${count}, minmax(0, 1fr))`);
  const body = container.querySelector<HTMLElement>('.chain-editor-body')!;
  const main = container.querySelector<HTMLElement>('.chain-editor-main')!;
  const draft = screen.getByLabelText('全局草稿') as HTMLTextAreaElement;
  const preview = screen.getByTestId('preview');
  fireEvent.change(draft, { target: { value: '新的提示词' } });
  main.scrollTop = 600; body.scrollTop = 300;
  fireEvent.click(screen.getByRole('tab', { name: destination }));
  expect(main.scrollTop).toBe(0); expect(body.scrollTop).toBe(0);
  expect(draft.hidden).toBe(true);
  main.scrollTop = 120; body.scrollTop = 80;
  fireEvent.click(screen.getByRole('tab', { name: '全局' }));
  expect(main.scrollTop).toBe(600); expect(body.scrollTop).toBe(300);
  expect(draft.hidden).toBe(false); expect(draft.value).toBe('新的提示词');
  expect(screen.getByLabelText('全局草稿')).toBe(draft);
  expect(screen.getByTestId('preview')).toBe(preview);
  fireEvent.click(screen.getByRole('tab', { name: destination }));
  expect(main.scrollTop).toBe(120); expect(body.scrollTop).toBe(80);
});

it.each([3, 4])('%s个分区左右键与首尾键切换并同步选中和键盘焦点', count => {
  render(<Harness options={count === 4 ? fourOptions : threeOptions} />);
  const global = screen.getByRole('tab', { name: '全局' });
  const character = screen.getByRole('tab', { name: '角色' });
  const last = screen.getByRole('tab', { name: count === 4 ? '参考' : '参数' });
  fireEvent.keyDown(global, { key: 'ArrowRight' });
  expect(character.getAttribute('aria-selected')).toBe('true');
  expect(character.tabIndex).toBe(0); expect(global.tabIndex).toBe(-1);
  expect(document.activeElement).toBe(character);
  fireEvent.keyDown(character, { key: 'End' });
  expect(document.activeElement).toBe(last);
  expect(last.getAttribute('aria-selected')).toBe('true');
  fireEvent.keyDown(last, { key: 'Home' });
  expect(document.activeElement).toBe(global);
  fireEvent.keyDown(global, { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(last);
  fireEvent.keyDown(last, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(global);
});

it('参考页隐藏后从四页恢复三页等宽，保留有效页的选中与焦点并按新顺序循环', () => {
  const onChange = vi.fn();
  const view = render(<LabEditorTabs value="params" options={fourOptions} onChange={onChange} />);
  const params = screen.getByRole('tab', { name: '参数' });
  params.focus();
  view.rerender(<LabEditorTabs value="params" options={threeOptions} onChange={onChange} />);
  expect(screen.getAllByRole('tab')).toHaveLength(3);
  expect(screen.queryByRole('tab', { name: '参考' })).toBeNull();
  expect(screen.getByRole('tablist').style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');
  expect(params.getAttribute('aria-selected')).toBe('true'); expect(params.tabIndex).toBe(0);
  expect(document.activeElement).toBe(params); expect(onChange).not.toHaveBeenCalled();
  fireEvent.keyDown(params, { key: 'ArrowRight' });
  expect(onChange).toHaveBeenCalledWith('global');
  expect(document.activeElement).toBe(screen.getByRole('tab', { name: '全局' }));
});

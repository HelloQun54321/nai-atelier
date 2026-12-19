// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PromptPurposePicker } from '../../components/PromptPurposePicker';
import { PROMPT_PURPOSE_GROUPS, PROMPT_PURPOSES } from '../../services/promptPurposes.mjs';
import { openPurposeGroup } from '../support/promptPurposeGroups';

afterEach(cleanup);

it('用途选择的两组顺序一致，收起保留选择，所有 7 个用途都可进入', () => {
  const change = vi.fn();
  render(<PromptPurposePicker value={['clothing']} onChange={change} />);
  expect(screen.getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual(PROMPT_PURPOSE_GROUPS.map(group => group.label));
  for (const group of PROMPT_PURPOSE_GROUPS) {
    openPurposeGroup(group.label);
    const section = screen.getByRole('button', { name: group.label }).closest('section')!;
    for (const id of group.purposes) expect(within(section).getByRole('button', { name: PROMPT_PURPOSES.find(item => item.id === id)!.label })).toBeTruthy();
  }
  fireEvent.click(screen.getByRole('button', { name: '动作与神态' }));
  expect(change).toHaveBeenLastCalledWith(['clothing', 'pose']);
  fireEvent.click(screen.getByRole('button', { name: '人物' }));
  openPurposeGroup('人物');
  expect(screen.getByRole('button', { name: '服饰穿搭' }).getAttribute('aria-pressed')).toBe('true');
});

it('平铺模式下 7 个用途直接分组展示，隐藏重复 legend', () => {
  const change = vi.fn();
  render(<PromptPurposePicker flat hideLabel value={['pose']} onChange={change} />);
  expect(screen.queryByText('用途 Tag')).toBeNull();
  for (const group of PROMPT_PURPOSE_GROUPS) {
    const section = screen.getByText(group.label).closest('section')!;
    for (const id of group.purposes) {
      expect(within(section).getByRole('button', { name: PROMPT_PURPOSES.find(item => item.id === id)!.label })).toBeTruthy();
    }
  }
  expect(screen.getByRole('button', { name: '动作与神态' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '动作与神态' }));
  expect(change).toHaveBeenLastCalledWith([]);
});

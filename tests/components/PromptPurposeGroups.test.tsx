// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PromptPurposePicker } from '../../components/PromptPurposePicker';
import { PROMPT_PURPOSES } from '../../services/promptPurposes.mjs';

afterEach(cleanup);

it('用途逐项返回稳定 ID，追加、取消和禁用都不改变其他选项', () => {
  const change = vi.fn();
  const selected = ['clothing'] as const;
  const view = render(<PromptPurposePicker value={selected} onChange={change} />);
  for (const { id, label } of PROMPT_PURPOSES) {
    const button = screen.getByRole('button', { name: label });
    expect(button.getAttribute('aria-pressed')).toBe(String(id === 'clothing'));
    fireEvent.click(button);
    expect(change).toHaveBeenLastCalledWith(id === 'clothing' ? [] : ['clothing', id]);
  }
  change.mockClear();
  view.rerender(<PromptPurposePicker value={selected} disabled onChange={change} />);
  fireEvent.click(screen.getByRole('button', { name: '服饰穿搭' }));
  expect(change).not.toHaveBeenCalled();
});

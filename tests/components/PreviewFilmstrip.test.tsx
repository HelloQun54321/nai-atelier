// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PreviewFilmstrip, type PreviewFilmstripItem } from '../../components/PreviewFilmstrip';

beforeAll(() => {
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = () => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    });
  }
});

const makeItem = (id: string, width = 832, height = 1216): PreviewFilmstripItem => ({
  id,
  imageUrl: `https://example.com/${id}.png`,
  width,
  height,
  createdAt: 1000,
});

describe('PreviewFilmstrip', () => {
  afterEach(() => cleanup());

  it('hides an empty strip and lets the first image be selected', () => {
    const onSelect = vi.fn();
    const { container, rerender } = render(<PreviewFilmstrip items={[]} onSelect={onSelect} />);
    expect(container.firstChild).toBeNull();
    rerender(<PreviewFilmstrip items={[makeItem('a')]} activeId="a" onSelect={onSelect} />);
    const option = screen.getByRole('option', { selected: true });
    fireEvent.click(option);
    expect(onSelect).toHaveBeenCalledWith(0);
  });

  it('highlights the active item, handles selection clicks, and maps vertical wheel to horizontal scroll', () => {
    const onSelect = vi.fn();
    const items = [makeItem('a', 832, 1216), makeItem('b', 1216, 832), makeItem('c', 1024, 1024)];
    render(<PreviewFilmstrip items={items} activeId="b" onSelect={onSelect} />);

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(3);
    expect(options[0].getAttribute('data-active')).toBe('false');
    expect(options[1].getAttribute('data-active')).toBe('true');
    expect(options[1].getAttribute('aria-selected')).toBe('true');

    fireEvent.click(options[2]);
    expect(onSelect).toHaveBeenCalledWith(2);

    const track = options[0].parentElement as HTMLDivElement;
    Object.defineProperty(track, 'scrollWidth', { value: 600, configurable: true });
    Object.defineProperty(track, 'clientWidth', { value: 300, configurable: true });
    track.scrollLeft = 20;
    fireEvent.wheel(track, { deltaY: 60, deltaX: 0 });
    expect(track.scrollLeft).toBe(80);
  });
});

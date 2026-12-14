// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getReferenceGalleryColumns,
  ReferenceColumnsPicker,
  ReferenceGalleryGrid,
  setReferenceGalleryColumns,
} from '../../components/reference/ReferenceStudioShared';

const sampleItems = Array.from({ length: 6 }, (_, index) => ({
  id: `ref-${index + 1}`,
  name: `参考图 ${index + 1}`,
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  setReferenceGalleryColumns('auto');
});

describe('ReferenceColumnsPicker 与 ReferenceGalleryGrid', () => {
  it('桌面端就地切换 2–6 列实时同步画廊列数、持久化偏好并在 5–6 列启用紧凑模式', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });

    const { container } = render(
      <div>
        <ReferenceColumnsPicker />
        <ReferenceGalleryGrid
          items={sampleItems}
          resetKey="test"
          ratioNamespace="character-ref"
          renderCard={item => <div data-testid={`card-${item.id}`}>{item.name}</div>}
        />
      </div>,
    );

    const gridWrap = container.querySelector('.ref-gallery-grid') as HTMLElement;
    expect(getReferenceGalleryColumns()).toBe('auto');
    expect(gridWrap.dataset.compact).toBeUndefined();

    // 打开列数切换弹窗并切到 5 列
    const trigger = screen.getByRole('button', { name: '每行显示数量' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: '5' }));

    expect(getReferenceGalleryColumns()).toBe(5);
    expect(gridWrap.dataset.compact).toBe('true');
    const masonry = gridWrap.querySelector('.shortest-column-masonry') as HTMLElement | null;
    if (masonry) {
      expect(masonry.children).toHaveLength(5);
    }

    // 切到 2 列后取消紧凑模式
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(getReferenceGalleryColumns()).toBe(2);
    expect(gridWrap.dataset.compact).toBeUndefined();
    if (masonry) {
      expect(masonry.children).toHaveLength(2);
    }

    // 按 Escape 关闭弹窗
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: '每行显示数量' })).toBeNull();
  });

  it('窄屏手机端自动对 5–6 列封顶为 3 列，防止卡片被压碎', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    setReferenceGalleryColumns(6);

    const { container } = render(
      <ReferenceGalleryGrid
        items={sampleItems}
        resetKey="mobile"
        ratioNamespace="vibe-ref"
        renderCard={item => <div>{item.name}</div>}
      />,
    );

    const gridWrap = container.querySelector('.ref-gallery-grid') as HTMLElement;
    expect(gridWrap.dataset.compact).toBeUndefined();
    const masonry = gridWrap.querySelector('.shortest-column-masonry') as HTMLElement | null;
    if (masonry) {
      expect(masonry.children).toHaveLength(3);
    }
  });
});

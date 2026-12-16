// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyForceFreeResolution, clampToFreeResolution, OPUS_FREE_PIXEL_LIMIT } from '../../services/aspectRatio';
import { ChainEditorParams } from '../../components/ChainEditorParams';
import type { NAIParams } from '../../types';

const baseParams: NAIParams = {
  model: 'nai-diffusion-5-full',
  width: 1408,
  height: 2048,
  steps: 28,
  scale: 5,
  sampler: 'k_euler',
  seed: 42,
};

afterEach(() => {
  cleanup();
});

describe('强制免费分辨率（forceFreeResolution）', () => {
  it('clampToFreeResolution 保留免费尺寸并将超限分辨率等比收敛至 64px 免费基准', () => {
    expect(clampToFreeResolution(832, 1216)).toEqual({ width: 832, height: 1216 });
    expect(clampToFreeResolution(1408, 2048)).toEqual({ width: 832, height: 1216 });
    expect(clampToFreeResolution(1536, 1536)).toEqual({ width: 1024, height: 1024 });
    expect(clampToFreeResolution(2048, 1152)).toEqual({ width: 1344, height: 768 });

    const custom = clampToFreeResolution(1600, 1280);
    expect(custom.width % 64).toBe(0);
    expect(custom.height % 64).toBe(0);
    expect(custom.width * custom.height).toBeLessThanOrEqual(OPUS_FREE_PIXEL_LIMIT);

    expect(applyForceFreeResolution(baseParams, false)).toBe(baseParams);
    expect(applyForceFreeResolution(baseParams, true)).toMatchObject({ width: 832, height: 1216, seed: 42 });
  });

  it('开启强制免费后锁定倍率控件、展示免费基准与原尺寸说明，且不改写原草稿，切画幅仍可用', () => {
    const setParams = vi.fn();
    const onToggle = vi.fn();
    const { rerender } = render(
      <ChainEditorParams
        params={baseParams}
        setParams={setParams}
        canEdit
        markChange={vi.fn()}
        forceFreeResolution
        onForceFreeResolutionChange={onToggle}
      />,
    );

    expect(screen.getByText('832×1216')).toBeTruthy();
    expect(screen.getByText('免费')).toBeTruthy();
    expect(screen.getByText('已强制免费（原 1408×2048）')).toBeTruthy();
    expect(setParams).not.toHaveBeenCalled();

    const toggle = screen.getByRole('switch', { name: '强制免费' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect((screen.getByRole('textbox', { name: '分辨率倍率数值' }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('textbox', { name: '分辨率倍率数值' }) as HTMLInputElement).value).toBe('1.00');
    expect((screen.getByRole('slider', { name: '尺寸缩放滑块' }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '1.5×' }) as HTMLButtonElement).disabled).toBe(true);

    // 画幅比例仍可自由切换，并直接落在该画幅的 1.00× 免费基准
    fireEvent.change(screen.getByRole('combobox', { name: '图片画幅比例' }), { target: { value: '16:9' } });
    expect(setParams).toHaveBeenCalledWith(expect.objectContaining({ width: 1344, height: 768 }));

    // 点击开关回调关闭，关闭后恢复展示原尺寸
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(false);

    rerender(
      <ChainEditorParams
        params={baseParams}
        setParams={setParams}
        canEdit
        markChange={vi.fn()}
        forceFreeResolution={false}
        onForceFreeResolutionChange={onToggle}
      />,
    );
    expect(screen.getByText('1408×2048')).toBeTruthy();
    expect(screen.getByText('超出免费')).toBeTruthy();
    expect((screen.getByRole('slider', { name: '尺寸缩放滑块' }) as HTMLInputElement).disabled).toBe(false);
  });
});

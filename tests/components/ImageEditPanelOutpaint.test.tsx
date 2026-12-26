// @vitest-environment jsdom
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLabImageEditDraft } from '../../services/labWorkspace';
import { DEFAULT_LAB_PAGE_LAYOUTS } from '../../services/appearancePreferences';
import { createOutpaintCanvas } from '../../services/imageEdit';
import { ImageEditPanel, ImageEditRequest } from '../../components/ImageEditPanel';
import type { ImageEditCanvasExpansion } from '../../types';

vi.mock('../../services/imageEdit', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/imageEdit')>(),
  dataUrlToBlob: async (data: string) => new Blob([data]),
  createOutpaintCanvas: vi.fn(async (_source: Blob, expansion: ImageEditCanvasExpansion) => {
    const width = 832 + expansion.left + expansion.right;
    const height = 1216 + expansion.top + expansion.bottom;
    const image = document.createElement('canvas'), mask = document.createElement('canvas');
    image.width = mask.width = width; image.height = mask.height = height;
    return { image, mask, width, height };
  }),
}));
vi.mock('../../components/ImageEditControls', () => ({ ImageEditControls: (props: React.ComponentProps<typeof import('../../components/ImageEditControls').ImageEditControls>) => <div>
  <canvas ref={props.canvasProps.imageCanvasRef} data-testid="image" />
  <canvas ref={props.canvasProps.maskCanvasRef} />
  <canvas ref={props.canvasProps.overlayCanvasRef} />
  <button onClick={props.onApplyOutpaint}>应用</button>
  <button onClick={() => props.onFocusedChange(false)}>普通重绘</button>
  <button onClick={props.onInvertMask}>反选蒙版</button>
  <button onClick={props.onClearMask}>清空蒙版</button>
  <button onClick={() => props.onExpansionChange({ top: 0, bottom: 0, left: 192, right: 192 })}>正方形</button>
  <output data-testid="source">{props.outpaintSourceSize?.width}×{props.outpaintSourceSize?.height}</output>
</div> }));
vi.mock('../../components/ImageEditPreview', () => ({ ImageEditPreview: (props: { canGenerate: boolean; unavailableLabel?: string; onGenerate: () => void }) => <>
  <output data-testid="desktop-status">{props.unavailableLabel || '生成'}</output>
  <button disabled={!props.canGenerate} onClick={props.onGenerate}>生成</button></> }));

const expansion = { top: 128, bottom: 192, left: 0, right: 0 };
const params = { width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral' };
const onCanvasChange = vi.fn(), onGenerate = vi.fn(async (_request: ImageEditRequest) => undefined);
const readBlobText = (blob: Blob) => new Promise<string>(resolve => {
  const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsText(blob);
});
const Harness = ({ restored = false, operation = 'outpaint', baseImage = 'original-image', isBaseImageLoading = false }: { restored?: boolean; operation?: 'outpaint' | 'inpaint' | 'image-to-image'; baseImage?: string | null; isBaseImageLoading?: boolean }) => {
  const [draft, setDraft] = useState(() => createLabImageEditDraft(operation, 'night sky, water', '', params,
    { expansion, ...(restored ? { appliedExpansion: expansion } : {}) }));
  const [mobileLabel, setMobileLabel] = useState('');
  return <><output data-testid="mobile-status">{mobileLabel}</output><ImageEditPanel baseImage={baseImage} isBaseImageLoading={isBaseImageLoading} previewImage={null} operation={operation} draft={draft} layout={DEFAULT_LAB_PAGE_LAYOUTS[operation]}
    tagAssistEnabled={false} apiKey="" notify={vi.fn()} generationCostLabel={() => '点数'}
    onPromptChange={vi.fn()} onNegativePromptChange={vi.fn()} onPromptSource={vi.fn()}
    onDraftChange={patch => setDraft(previous => ({ ...previous, ...patch }))}
    onBaseImageChange={vi.fn()} onCanvasChange={onCanvasChange} onGenerate={onGenerate}
    onGenerateBarChange={bar => setMobileLabel(bar.unavailableLabel || '生成')}
    onOpenLightbox={vi.fn()} getDownloadFilename={() => 'fixture.png'} /></>;
};
const expectStatus = (label: string) => {
  expect(screen.getByTestId('desktop-status').textContent).toBe(label);
  expect(screen.getByTestId('mobile-status').textContent).toBe(label);
};

beforeEach(() => {
  vi.mocked(createOutpaintCanvas).mockClear(); onCanvasChange.mockClear(); onGenerate.mockClear();
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 832, height: 1216, close: vi.fn() })));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
    drawImage: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn(), putImageData: vi.fn(),
    createImageData: () => ({ data: new Uint8ClampedArray(4) }),
    getImageData: () => ({ data: new Uint8ClampedArray([255, 255, 255, 255]) }),
  }) as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (this: HTMLCanvasElement) { return `data:image/png;base64,${this.width}x${this.height}`; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('扩图应用与提交', () => {
  it('同一张图片重新作为底图导入时，依旧重建画布并清除上轮扩展与蒙版', async () => {
    const clearRect = vi.fn();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(() => ({
      drawImage: vi.fn(), clearRect, putImageData: vi.fn(),
      createImageData: () => ({ data: new Uint8ClampedArray(4) }),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    }) as unknown as CanvasRenderingContext2D);
    const draft = createLabImageEditDraft('outpaint', 'current style', '', params,
      { baseImageRef: 'same-asset', expansion, appliedExpansion: expansion });
    const props = {
      baseImage: 'same-image', baseImageVersion: 0, previewImage: null, operation: 'outpaint' as const,
      draft, layout: DEFAULT_LAB_PAGE_LAYOUTS.outpaint, tagAssistEnabled: false, apiKey: '', notify: vi.fn(),
      generationCostLabel: () => '点数', onPromptChange: vi.fn(), onNegativePromptChange: vi.fn(),
      onPromptSource: vi.fn(), onDraftChange: vi.fn(), onBaseImageChange: vi.fn(), onCanvasChange,
      onGenerate, onOpenLightbox: vi.fn(), getDownloadFilename: () => 'fixture.png',
    };
    const view = render(<ImageEditPanel {...props} />);
    await waitFor(() => expect(screen.getByTestId('image')).toHaveProperty('height', 1536));
    const previousClears = clearRect.mock.calls.length;
    view.rerender(<ImageEditPanel {...props} baseImageVersion={1} draft={{ ...draft,
      expansion: { top: 0, right: 0, bottom: 0, left: 0 }, appliedExpansion: undefined,
    }} />);
    await waitFor(() => expect(screen.getByTestId('image')).toHaveProperty('height', 1216));
    await waitFor(() => expect(screen.getByTestId('desktop-status').textContent).toBe('请先涂画重绘区域'));
    expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(true);
    expect(clearRect.mock.calls.length).toBeGreaterThan(previousClears);
    expect(createOutpaintCanvas).toHaveBeenCalledTimes(1);
    expect(createImageBitmap).toHaveBeenCalledTimes(2);
  });

  it('重复应用不会叠加，改比例重新从原图生成，未应用时拦截生成', async () => {
    render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('832×1216'));
    await waitFor(() => expectStatus('请先应用画布扩展'));
    expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('应用')); fireEvent.click(screen.getByText('应用'));
    await waitFor(() => expect(onCanvasChange).toHaveBeenCalledTimes(1));
    expect(onCanvasChange.mock.calls[0][0]).toBe('original-image');
    expect(await readBlobText(vi.mocked(createOutpaintCanvas).mock.calls[0][0])).toBe('original-image');
    expect(screen.getByTestId('image')).toHaveProperty('height', 1536);
    await waitFor(() => expectStatus('生成'));
    fireEvent.click(screen.getByText('应用'));
    expect(createOutpaintCanvas).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '生成' }));
    expect(onGenerate.mock.calls[0][0]).toMatchObject({ canvasWidth: 832, canvasHeight: 1536, expansion });
    fireEvent.click(screen.getByText('正方形'));
    expectStatus('请先应用画布扩展');
    expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('应用'));
    await waitFor(() => expect(screen.getByTestId('image')).toHaveProperty('width', 1216));
    expect(screen.getByTestId('image')).toHaveProperty('height', 1216);
    expect(await readBlobText(vi.mocked(createOutpaintCanvas).mock.calls[1][0])).toBe('original-image');
  });

  it('重新进入时从原图恢复已应用画布，源图尺寸与请求画布分别保留', async () => {
    render(<Harness restored />);
    // 画布像素可能先于 React 的尺寸状态恢复，两者都就绪后再验证提交。
    await waitFor(() => {
      expect(screen.getByTestId('image')).toHaveProperty('height', 1536);
      expect(screen.getByTestId('source').textContent).toBe('832×1216');
    });
    expect(vi.mocked(createOutpaintCanvas).mock.calls[0][1]).toEqual(expansion);
    await waitFor(() => expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '生成' }));
    expect(onGenerate.mock.calls[0][0]).toMatchObject({ canvasWidth: 832, canvasHeight: 1536, expansion });
  });

  it('扩图应用期间桌面和手机显示应用中，不继续提示未应用', async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    onCanvasChange.mockReturnValueOnce(pending);
    render(<Harness />);
    await waitFor(() => expectStatus('请先应用画布扩展'));
    fireEvent.click(screen.getByText('应用'));
    await waitFor(() => expectStatus('应用画布扩展中…'));
    expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { finish(); });
    await waitFor(() => expectStatus('生成'));
  });

  it.each(['image-to-image', 'inpaint', 'outpaint'] as const)('%s 没有底图时桌面和手机一致提示选择底图', async operation => {
    render(<Harness operation={operation} baseImage={null} />);
    await waitFor(() => expectStatus('请先选择底图'));
    expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(true);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('恢复本地底图期间两端显示读取中，读取结束后图生图可直接生成', async () => {
    const view = render(<Harness operation="image-to-image" isBaseImageLoading />);
    await waitFor(() => expectStatus('读取图片中…'));
    await waitFor(() => expect(screen.getByTestId('image')).toHaveProperty('height', 1216));
    expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(true);
    view.rerender(<Harness operation="image-to-image" />);
    await waitFor(() => expectStatus('生成'));
    expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('聚焦缺选区与普通重绘空蒙版分别提示，反选后可生成，清空立即恢复提示', async () => {
    const contexts = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(function (this: HTMLCanvasElement) {
      if (!contexts.has(this)) {
        let pixels = new Uint8ClampedArray(4);
        contexts.set(this, {
          drawImage: vi.fn(), clearRect: () => { pixels = new Uint8ClampedArray(4); },
          putImageData: (image: ImageData) => { pixels = new Uint8ClampedArray(image.data); },
          createImageData: () => ({ data: new Uint8ClampedArray(4) }),
          getImageData: () => ({ data: new Uint8ClampedArray(pixels) }),
        } as unknown as CanvasRenderingContext2D);
      }
      return contexts.get(this)!;
    });
    render(<Harness operation="inpaint" />);
    await waitFor(() => expectStatus('请先框选区域'));
    expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('普通重绘'));
    expectStatus('请先涂画重绘区域');
    fireEvent.click(screen.getByText('反选蒙版'));
    expectStatus('生成');
    fireEvent.click(screen.getByRole('button', { name: '生成' }));
    expect(onGenerate).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('清空蒙版'));
    expectStatus('请先涂画重绘区域');
    expect((screen.getByRole('button', { name: '生成' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

vi.mock('../../services/collectionFavorites', async original => ({
  ...await original<typeof import('../../services/collectionFavorites')>(),
  ensureCollection: vi.fn(async () => {}), loadCollection: vi.fn(async () => []),
  subscribeCollection: () => () => {}, collectionRevision: () => 0, collectionTargetActive: () => false,
  toggleCollectionTarget: vi.fn(async () => true), syncHistoryCollectionFavorites: vi.fn(async () => {}),
}));

import { describe, expect, it } from 'vitest';
import { buildImageEditParameters, deriveExtraNoiseSeed } from '../../services/imageEdit';
import { buildNaiImageEditPayload } from '../../services/naiPayload';
import { clampCropRectToAspect, floodFillImageData, hexToRgba, rgbaToHex, snapCropRectToValidSize } from '../../services/img2imgCanvasEngine';
import { estimateAugmentCost, formatEmotionAugmentPrompt } from '../../services/naiAugment';
import { computeEnhanceDimensions, ENHANCE_MAGNITUDE_PRESETS } from '../../services/naiEnhance';
import { LAB_DEFAULT_PARAMS } from '../../services/labWorkspace';

describe('图生图协议修复与色彩校正', () => {
  it('deriveExtraNoiseSeed 在 seed=0 时不返回负数 -1', () => {
    expect(deriveExtraNoiseSeed(0)).toBe(0);
    expect(deriveExtraNoiseSeed(1)).toBe(0);
    expect(deriveExtraNoiseSeed(12345)).toBe(12344);
  });

  it('buildNaiImageEditPayload 正确透传 color_correct 与安全 extra_noise_seed', () => {
    const payload = buildNaiImageEditPayload('1girl', 'bad', { ...LAB_DEFAULT_PARAMS, seed: 0 }, {
      operation: 'image-to-image',
      image: 'data:image/png;base64,AAAA',
      strength: 0.65,
      noise: 0.1,
      colorCorrect: true,
    });
    expect(payload.action).toBe('img2img');
    expect('color_correct' in payload.parameters && payload.parameters.color_correct).toBe(true);
    expect(payload.parameters.extra_noise_seed).toBe(0);

    const defaultParams = buildImageEditParameters('image-to-image', 'data:image/png;base64,AAAA', undefined, 0.7, 0, false);
    expect('color_correct' in defaultParams && defaultParams.color_correct).toBe(false);
  });
});

describe('图生图画板引擎核心算法', () => {
  it('hexToRgba / rgbaToHex 往返准确', () => {
    expect(hexToRgba('#4f46e5', 0.5)).toEqual([79, 70, 229, 128]);
    expect(rgbaToHex(79, 70, 229)).toBe('#4f46e5');
  });

  it('floodFillImageData 支持按合成边界采样并将填充结果写入当前图层', () => {
    // 4×4 画面：第 2 列是黑色竖墙，隔离左右两半
    const width = 4;
    const height = 4;
    const composite = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const isWall = x === 2;
        composite[idx] = isWall ? 0 : 255;
        composite[idx + 1] = isWall ? 0 : 255;
        composite[idx + 2] = isWall ? 0 : 255;
        composite[idx + 3] = 255;
      }
    }
    const targetLayer = new Uint8ClampedArray(width * height * 4); // 空白透明层
    const changed = floodFillImageData(targetLayer, width, height, 0, 0, [255, 0, 0, 255], 10, composite);
    expect(changed).toBe(true);
    // 左半侧 (x=0,1) 应被涂红，墙 (x=2) 和右半侧 (x=3) 保持透明
    expect(Array.from(targetLayer.slice(0, 4))).toEqual([255, 0, 0, 255]);
    expect(Array.from(targetLayer.slice(1 * 4, 2 * 4))).toEqual([255, 0, 0, 255]);
    expect(Array.from(targetLayer.slice(2 * 4, 3 * 4))).toEqual([0, 0, 0, 0]);
    expect(Array.from(targetLayer.slice(3 * 4, 4 * 4))).toEqual([0, 0, 0, 0]);
  });

  it('裁剪框比例锁定与 64px 合法尺寸吸附正确', () => {
    const locked = clampCropRectToAspect({ x: 100, y: 100, width: 400, height: 250 }, 1024, 1024, 1);
    expect(locked.width).toBe(locked.height);
    const snapped = snapCropRectToValidSize({ x: 50, y: 50, width: 500, height: 700 }, 1024, 1024);
    expect(snapped.width % 64).toBe(0);
    expect(snapped.height % 64).toBe(0);
    expect(snapped.x + snapped.width).toBeLessThanOrEqual(1024);
    expect(snapped.y + snapped.height).toBeLessThanOrEqual(1024);
  });
});

describe('官方导演工具与 Enhance 规则', () => {
  it('formatEmotionAugmentPrompt 按官方双分号格式拼接', () => {
    expect(formatEmotionAugmentPrompt('happy')).toBe('happy;;');
    expect(formatEmotionAugmentPrompt('Shy', 'blush, looking away')).toBe('shy;;blush, looking away');
  });

  it('estimateAugmentCost 区分 Opus 免费工具与始终付费的去除背景', () => {
    const freeLineart = estimateAugmentCost('lineart', 832, 1216, { opusActive: true });
    expect(freeLineart.cost).toBe(0);
    expect(freeLineart.freeOnOpus).toBe(true);

    const paidBg = estimateAugmentCost('bg-removal', 832, 1216, { opusActive: true });
    expect(paidBg.alwaysPaid).toBe(true);
    expect(paidBg.cost).toBeGreaterThan(20);
  });

  it('computeEnhanceDimensions 对齐 64px 并在超大尺寸时自动封顶', () => {
    expect(ENHANCE_MAGNITUDE_PRESETS).toHaveLength(5);
    const normal = computeEnhanceDimensions(832, 1216, 1.5);
    expect(normal.width % 64).toBe(0);
    expect(normal.height % 64).toBe(0);
    expect(normal.width).toBe(1280);
    expect(normal.height).toBe(1856);
    expect(normal.clamped).toBe(false);

    const capped = computeEnhanceDimensions(2048, 2048, 1.5);
    expect(capped.width * capped.height).toBeLessThanOrEqual(4_194_304);
    expect(capped.clamped).toBe(true);
  });
});

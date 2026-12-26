import { planPanelProtection, planPanelTrims, validatePanelTrimComposition, type PanelTrimComposition } from './comicPanelTrim.mjs';

function canvasContext(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建图片合成画布');
  return ctx;
}

async function patchBase(blob?: Blob, image?: string) {
  if (blob) return createImageBitmap(blob);
  if (!image) throw new Error('漫画分镜合成图片无效');
  return createImageBitmap(await (await fetch(image)).blob());
}

export async function composeTrimmedPanelsCanvas(
  result: Blob,
  spec: PanelTrimComposition,
  basePage?: Blob,
): Promise<Blob> {
  spec = validatePanelTrimComposition(spec);
  const raw = await createImageBitmap(result);
  const { width, height } = raw;
  let base: ImageBitmap | undefined;
  try {
    if (width > 8192 || height > 8192 || width * height > 16_777_216) throw new Error('漫画分镜合成图片无效');
    const ctx = canvasContext(width, height);
    ctx.drawImage(raw, 0, 0);
    const plans = planPanelTrims(spec, ctx.getImageData(0, 0, width, height).data, width, height);
    ctx.clearRect(0, 0, width, height);
    if (spec.mode === 'single-panel-patch') {
      base = await patchBase(basePage, spec.basePageImage);
      if (base.width !== width || base.height !== height) throw new Error('漫画分镜合成图片无效');
      ctx.drawImage(base, 0, 0);
    } else {
      ctx.fillStyle = spec.gutterColor;
      ctx.fillRect(0, 0, width, height);
    }

    const guards = planPanelProtection(spec, width, height);
    const original = guards.length ? ctx.getImageData(0, 0, width, height) : undefined;
    ctx.imageSmoothingQuality = 'high';
    ctx.lineCap = 'square';
    ctx.lineJoin = 'round';
    for (const { destination: dst, source: src, polygon, halo, feather, frame, borderWidth, borderColor } of plans) {
      const outline = new Path2D(polygon);
      if (halo) {
        ctx.lineWidth = halo * 2;
        ctx.strokeStyle = spec.gutterColor;
        ctx.stroke(outline);
      }
      ctx.save();
      ctx.clip(outline);
      if (feather) {
        // 羽化只作用于无框格的透明度，不模糊原稿和底纸。
        const layer = canvasContext(dst.width + 32, dst.height + 32);
        layer.translate(16 - dst.left, 16 - dst.top);
        layer.drawImage(raw, 0, 0);
        layer.globalCompositeOperation = 'destination-in';
        layer.filter = 'blur(4px)';
        layer.fill(new Path2D(feather));
        ctx.drawImage(layer.canvas, dst.left - 16, dst.top - 16);
      } else {
        ctx.drawImage(raw, src.left, src.top, src.width, src.height, dst.left, dst.top, dst.width, dst.height);
      }
      ctx.restore();
      if (frame) {
        ctx.lineWidth = borderWidth;
        ctx.strokeStyle = borderColor;
        ctx.stroke(new Path2D(frame));
      }
    }
    if (original) {
      // 保护区连同抗锯齿边缘直接保留原像素，避免对叠框或相邻共边做二次混色。
      const mask = canvasContext(width, height);
      mask.lineJoin = 'round';
      for (const { polygon, strokeWidth } of guards) {
        const outline = new Path2D(polygon);
        mask.fill(outline);
        if (strokeWidth > 0) {
          mask.lineWidth = strokeWidth;
          mask.stroke(outline);
        }
      }
      const alpha = mask.getImageData(0, 0, width, height).data;
      const output = ctx.getImageData(0, 0, width, height);
      const oldPixels = new Uint32Array(original.data.buffer), newPixels = new Uint32Array(output.data.buffer);
      for (let i = 0; i < newPixels.length; i++) if (alpha[4 * i + 3]) newPixels[i] = oldPixels[i];
      ctx.putImageData(output, 0, 0);
    }
    return await new Promise<Blob>((resolve, reject) => {
      ctx.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('图片处理失败')), 'image/png');
    });
  } finally {
    raw.close();
    base?.close();
  }
}

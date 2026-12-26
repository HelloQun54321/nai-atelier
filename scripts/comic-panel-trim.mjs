import sharp from 'sharp';
import { planPanelProtection, planPanelTrims, validatePanelTrimComposition } from '../services/comic/comicPanelTrim.mjs';

const invalidImage = () => Object.assign(new Error('漫画分镜合成图片无效'), { code: 'generation_output_invalid' });

async function decode(bytes) {
  if (!bytes?.length) throw invalidImage();
  const input = sharp(bytes, { limitInputPixels: 16_777_216 });
  const { format, width, height } = await input.metadata();
  if (!['png', 'jpeg', 'webp'].includes(format) || width > 8192 || height > 8192) throw invalidImage();
  return input.toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

function svg({ left, top, width, height }, body) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}" shape-rendering="geometricPrecision">${body}</svg>`);
}

async function panelMask({ destination, polygon, feather }) {
  if (!feather) return svg(destination, `<path d="${polygon}" fill="white"/>`);
  // 先在四周留足模糊半径，避免出血侧被 SVG 视口截断后产生白缝。
  const { left, top, width, height } = destination;
  const padded = { left: left - 16, top: top - 16, width: width + 32, height: height + 32 };
  const mask = svg(padded, `<defs>
    <filter id="blur"><feGaussianBlur stdDeviation="4"/></filter>
    <clipPath id="clip"><path d="${polygon}"/></clipPath></defs>
    <g clip-path="url(#clip)"><path d="${feather}" fill="white" filter="url(#blur)"/></g>`);
  return sharp(mask).extract({ left: 16, top: 16, width, height }).png().toBuffer();
}

// 仅写入有覆盖的像素，避免整页预乘/反预乘丢弃邻格透明像素的 RGB。
function paste(page, pageWidth, pixels, { left, top, width, height }, protection) {
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const src = 4 * (y * width + x), dst = 4 * ((top + y) * pageWidth + left + x);
    const alpha = pixels[src + 3] / 255;
    if (!alpha || protection?.[dst / 4]) continue;
    const background = page[dst + 3] / 255 * (1 - alpha);
    const total = alpha + background;
    for (let c = 0; c < 3; c++) page[dst + c] = Math.round((pixels[src + c] * alpha + page[dst + c] * background) / total);
    page[dst + 3] = Math.round(total * 255);
  }
}

export async function composeTrimmedPanels(bytes, spec, basePageBytes) {
  validatePanelTrimComposition(spec);
  const image = await decode(bytes);
  const { width, height } = image.info, raw = { width, height, channels: 4 };
  let page, protection;
  if (spec.mode === 'single-panel-patch') {
    const base = await decode(basePageBytes);
    if (base.info.width !== width || base.info.height !== height) throw invalidImage();
    page = base.data;
    const guards = planPanelProtection(spec, width, height);
    if (guards.length) {
      const body = guards.map(({ polygon, strokeWidth }) =>
        `<path d="${polygon}" fill="white" stroke="white" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`).join('');
      const mask = svg({ left: 0, top: 0, width, height }, body);
      protection = await sharp(mask).extractChannel('alpha').raw().toBuffer();
    }
  } else {
    page = await sharp({ create: { ...raw, background: spec.gutterColor } }).raw().toBuffer();
  }
  for (const plan of planPanelTrims(spec, image.data, width, height)) {
    const { destination: dst, source: src, halo, frame, borderWidth, borderColor, polygon } = plan;
    // 光环与单框会伸到画格包围盒外，单格回贴时只重描该格的框。
    const padding = Math.ceil(Math.max(halo, borderWidth)) + 1;
    const left = Math.max(0, dst.left - padding), top = Math.max(0, dst.top - padding);
    const bounds = {
      left, top,
      width: Math.min(width, dst.left + dst.width + padding) - left,
      height: Math.min(height, dst.top + dst.height + padding) - top,
    };
    const stroke = async (d, color, size) => {
      const input = svg(bounds, `<path d="${d}" fill="none" stroke="${color}" stroke-width="${size}" stroke-linecap="square" stroke-linejoin="round"/>`);
      paste(page, width, await sharp(input).ensureAlpha().raw().toBuffer(), bounds, protection);
    };
    if (halo) await stroke(polygon, spec.gutterColor, halo * 2);

    // 共享几何保留小数，直到 sharp.extract 才对齐最近的整数像素。
    const sw = Math.max(1, Math.round(src.width)), sh = Math.max(1, Math.round(src.height));
    const extract = {
      left: Math.min(width - sw, Math.max(0, Math.round(src.left))),
      top: Math.min(height - sh, Math.max(0, Math.round(src.top))),
      width: sw, height: sh,
    };
    const pixels = await sharp(image.data, { raw }).extract(extract)
      .resize(dst.width, dst.height, { kernel: 'lanczos3', fit: 'fill' })
      .composite([{ input: await panelMask(plan), blend: 'dest-in' }]).raw().toBuffer();
    paste(page, width, pixels, dst, protection);
    if (frame) await stroke(frame, borderColor, borderWidth);
  }
  return sharp(page, { raw }).png().toBuffer();
}

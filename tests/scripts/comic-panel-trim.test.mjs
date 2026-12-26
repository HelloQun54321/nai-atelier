import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { composeTrimmedPanels } from '../../scripts/comic-panel-trim.mjs';
import { planPanelTrims, validatePanelTrimComposition } from '../../services/comic/comicPanelTrim.mjs';

const size = 512;
const raw = { width: size, height: size, channels: 4 };
const quad = (left, top, right, bottom) => [[left, top], [right, top], [right, bottom], [left, bottom]];
const panel = (points = quad(64, 64, 448, 448), options) => ({
  id: 'p1', points: points.map(([x, y]) => [x / size, y / size]), borderWidth: 2, ...options,
});
const full = (...panels) => ({ mode: 'full-page', gutterColor: '#ffffff', panels });
const image = value => {
  const data = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = 4 * (y * size + x);
    data[i] = data[i + 1] = data[i + 2] = value(x, y);
    data[i + 3] = 255;
  }
  return data;
};
const png = data => sharp(data, { raw }).png().toBuffer();
const render = async (data, spec, base) => {
  const bytes = await composeTrimmedPanels(await png(data), spec, base && await png(base));
  return sharp(bytes).ensureAlpha().raw().toBuffer();
};
const gray = (data, x, y) => data[4 * (y * size + x)];
const plan = (data, spec = full(panel())) => planPanelTrims(spec, data, size, size)[0];

test('拒绝越界、退化、颜色注入和超限参数，单格回贴只接受一个目标', async () => {
  const frame = panel();
  const valid = full(frame);
  assert.equal(validatePanelTrimComposition(valid), valid);
  for (const spec of [
    full(), full(...Array(33).fill(frame)), full({ ...frame, points: [[0, 0], [1, 1], [1, 1]] }),
    full(panel(quad(-1, 0, 80, 80))), full(panel(quad(0, 0, NaN, 1))), full({ ...frame, borderWidth: -1 }),
    full({ ...frame, points: Array(20).fill(frame.points).flat() }), full({ ...frame, insetHaloPx: Infinity }),
    full({ ...frame, borderColor: '#fff"/><image href="x' }), full({ ...frame, pageBleedEdges: { left: '1' } }),
    { ...valid, gutterColor: 'url(#x)' }, { ...valid, maxCliffScanPx: 1000 }, { ...valid, axisCropPx: '6' },
    { ...valid, mode: 'single-panel-patch', basePageImage: 'https://example.test' },
    { ...valid, mode: 'single-panel-patch', protectedPanels: [{ ...frame, points: [[0, 0]] }] },
    { ...full(frame, frame), mode: 'single-panel-patch' },
  ]) assert.throws(() => validatePanelTrimComposition(spec), { code: 'generation_output_invalid' });

  const patch = { ...valid, mode: 'single-panel-patch' };
  const bytes = await png(image(() => 100));
  const encoded = bytes.toString('base64');
  assert.equal(validatePanelTrimComposition({ ...patch, basePageImage: encoded }).basePageImage, `data:image/png;base64,${encoded}`);
  await assert.rejects(composeTrimmedPanels(bytes, patch), { code: 'generation_output_invalid' });
  await assert.rejects(composeTrimmedPanels(bytes, patch, await sharp(bytes).resize(64, 64).png().toBuffer()), { code: 'generation_output_invalid' });
});

test('连续黑带允许 4px 接缝过渡，识别 30px 内黑框并只画一条 2px 线', async () => {
  const data = image((x, y) => {
    const d = Math.min(x - 64, 447 - x, y - 64, 447 - y);
    return d >= 4 && d < 30 ? 0 : 213;
  });
  const out = await render(data, full(panel()));
  for (const x of [63, 64, 447, 448]) assert.equal(gray(out, x, 256), 10);
  for (const x of [62, 449]) assert.equal(gray(out, x, 256), 255);
  for (let x = 65; x < 447; x++) assert.ok(gray(out, x, 256) > 200, `格内 x=${x} 有残余黑线`);
});

test('扫描到 38px 才结束仍需后续三行断崖证据，夜空不触发额外内裁', () => {
  const sky = image(() => 12);
  const skyWithLine = image((x, y) => y === 85 && x < 256 ? 190 : 12);
  const cutoff = depth => image((x, y) => y >= 64 && y < 64 + depth ? 0 : 230);
  assert.equal(plan(sky).source.top, 70.5);
  assert.equal(plan(skyWithLine).source.top, 70.5);
  assert.equal(plan(cutoff(36)).source.top, 98);
  assert.equal(plan(cutoff(37)).source.top, 70.5);
  assert.equal(plan(cutoff(30), { ...full(panel()), maxCliffScanPx: 15 }).source.top, 70.5);
});

test('斜切格按法向裁掉真实黑带，反序顶点与横竖缩放比例保持一致', async () => {
  const points = [[64, 64], [448, 64], [320, 448], [64, 448]];
  const data = image((x, y) => (448 - x - (y - 64) / 3) / Math.hypot(1, 1 / 3) < 24 ? 0 : 215);
  const spec = full(panel(points));
  const { source, destination } = plan(data, spec);
  assert.equal(source.width / destination.width, source.height / destination.height);
  assert.deepEqual(plan(data, full(panel([...points].reverse()))).source, source);
  const out = await render(data, spec);
  for (let y = 80; y < 435; y++) {
    const edge = Math.floor(448 - (y - 64) / 3);
    assert.ok(gray(out, edge - 3, y) > 195, `斜边 y=${y} 残留黑带`);
    assert.equal(gray(out, edge + 3, y), 255);
  }
});

test('不对称窄长格使用安全框内的最大居中等比矩形', () => {
  const data = image((x, y) => x >= 64 && x < 94 ? 20 : 150);
  const { source: s, destination: d } = plan(data, full(panel(quad(64, 128, 448, 384))));
  assert.equal(s.left, 96);
  assert.ok(Math.abs(s.width * d.height - s.height * d.width) < 1e-8);
  assert.equal(s.top + s.height / 2, 256);
});

test('回忆页镜像扫描白带并重描白框，底纸保持指定黑色', async () => {
  const data = image((x, y) => y < 88 ? 255 : 94);
  const out = await render(data, { ...full(panel()), isFlashback: true, gutterColor: '#08080a' });
  assert.equal(gray(out, 256, 62), 8);
  assert.equal(gray(out, 256, 63), 255);
  assert.equal(gray(out, 256, 64), 255);
  assert.ok(gray(out, 256, 65) < 110);
});

test('整页真出血不内裁、不描框，子区中缝与远离纸边的误标边仍描框', async () => {
  const data = image((x, y) => x < 8 ? 90 : 180);
  const bleed = { left: true, right: true, top: true, bottom: true };
  const all = full(panel(quad(0, 0, size, size), { pageBleedEdges: bleed }));
  assert.deepEqual(await render(data, all), data);
  const split = full(panel(quad(0, 16, size, size), { pageBleedEdges: { ...bleed, bottom: false } }));
  const out = await render(data, split);
  assert.equal(gray(out, 256, 16), 10);
  assert.equal(gray(out, 256, size - 1), 10);
  assert.equal(gray(out, size - 1, 256), 180);
});

test('无框格内缩并柔化透明度，出血侧保留原图，纸面不留硬框', async () => {
  const data = image(() => 60);
  const p = panel(quad(0, 64, 448, 448), { borderWidth: 0, pageBleedEdges: { left: true } });
  const out = await render(data, full(p));
  assert.equal(gray(out, 256, 63), 255);
  const ramp = [64, 69, 74, 90].map(y => gray(out, 256, y));
  assert.ok(ramp[0] < 255 && ramp[0] > ramp[1] && ramp[1] > ramp[2] && ramp[2] > ramp[3], ramp.join(','));
  assert.equal(gray(out, 0, 256), 60);
});

test('叠框压在主格之上，外圈先盖底纸光环，再按自定义宽度重描', async () => {
  const inset = panel(quad(128, 128, 384, 384), { id: 'inset', inset: true, borderWidth: 4, borderColor: '#444444' });
  const out = await render(image(() => 154), full(inset, panel()));
  assert.equal(gray(out, 110, 256), 154);
  assert.equal(gray(out, 114, 256), 255);
  for (let x = 126; x <= 129; x++) assert.equal(gray(out, x, 256), 68);
  assert.equal(gray(out, 130, 256), 154);
});

test('单格回贴保留目标框以外的每个 RGBA 字节，含叠框光环及透明区', async () => {
  const base = image((x, y) => (x + y) % 256);
  for (let i = 0; i < base.length; i += 4) base[i + 3] = (i / 4) % 256;
  const target = panel(quad(128, 128, 384, 384), { inset: true });
  const out = await render(image(() => 180), { ...full(target), mode: 'single-panel-patch' }, base);
  assert.equal(gray(out, 256, 256), 180);
  assert.equal(gray(out, 127, 256), 10);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (x >= 127 && x < 385 && y >= 127 && y < 385) continue;
    const pos = (y * size + x) * 4;
    assert.equal(out.readUInt32LE(pos), base.readUInt32LE(pos));
  }
});

test('斜切单格只回贴多边形与单框，不碰包围盒中位于斜边外的邻格', async () => {
  const target = panel([[64, 64], [448, 64], [320, 448], [64, 448]]);
  const base = image((x, y) => (x + y) % 256);
  const out = await render(image(() => 170), { ...full(target), mode: 'single-panel-patch' }, base);
  for (let y = 66; y < 446; y++) {
    const edge = Math.ceil(448 - (y - 64) / 3);
    assert.equal(gray(out, edge - 5, y), 170);
    const start = 4 * (y * size + edge + 2), end = 4 * (y + 1) * size;
    assert.deepEqual(out.subarray(start, end), base.subarray(start, end));
  }
});

test('相邻格共边保持原有一条单框，主格重绘不能覆盖更高叠框与光环', async () => {
  const target = panel(quad(64, 64, 320, 448));
  const neighbor = panel(quad(320, 64, 448, 448), { id: 'right' });
  const overlay = panel(quad(128, 128, 224, 224), { id: 'inset', inset: true });
  const base = image((x, y) => {
    if (x === 319 || x === 320) return 28;
    if (x >= 112 && x < 240 && y >= 112 && y < 240) return 254;
    return (x + y) % 256;
  });
  const out = await render(image(() => 177), {
    ...full(target), mode: 'single-panel-patch', protectedPanels: [neighbor, overlay],
  }, base);
  for (let y = 64; y < 448; y++) {
    assert.equal(gray(out, 318, y), y === 64 || y === 447 ? 10 : 177);
    const start = 4 * (y * size + 319), end = 4 * (y + 1) * size;
    assert.deepEqual(out.subarray(start, end), base.subarray(start, end));
  }
  assert.equal(gray(out, 111, 170), 177);
  assert.equal(gray(out, 112, 170), 254);
  assert.equal(gray(out, 170, 170), 254);
  assert.equal(gray(out, 239, 170), 254);
  assert.equal(gray(out, 240, 170), 177);
});

test('连续回贴直格和斜格时内部纹理保持原坐标', async () => {
  const base = image((x, y) => (x * 7 + y * 13) % 256);
  for (const points of [quad(64, 64, 448, 448), [[64, 64], [448, 64], [320, 448], [64, 448]]]) {
    const spec = { ...full(panel(points)), mode: 'single-panel-patch' };
    let out = base;
    for (let i = 0; i < 3; i++) out = await render(out, spec, out);
    for (let y = 70; y < 440; y++) {
      const row = y * size * 4;
      assert.deepEqual(out.subarray(row + 280, row + 1240), base.subarray(row + 280, row + 1240));
    }
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { handleComicInpaintRequest } from '../../scripts/media-gateway.mjs';
import { LamaInpaintService, padReflect101, reflect101Index } from '../../scripts/lama-inpaint.mjs';
import { LAMA_INPAINT_MODEL } from '../../services/comicInpaintModels.mjs';

const digest = data => createHash('sha256').update(data).digest('hex');
const modelBytes = Buffer.from('synthetic-lama-model-content');
const modelDefinition = {
  ...LAMA_INPAINT_MODEL,
  files: [{ name: 'lama_fp32.onnx', size: modelBytes.length, sha256: digest(modelBytes), label: 'LaMa 修复模型' }],
};

const makeImage = async (width, height, pixelAt) => {
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelAt(x, y);
      const index = (y * width + x) * 4;
      raw[index] = r;
      raw[index + 1] = g;
      raw[index + 2] = b;
      raw[index + 3] = a;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 4 } }).png().toBuffer();
};

const makeMask = async (width, height, painted) => {
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = painted(x, y) ? 255 : 0;
      const index = (y * width + x) * 4;
      raw[index] = value;
      raw[index + 1] = value;
      raw[index + 2] = value;
      raw[index + 3] = 255;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 4 } }).png().toBuffer();
};

const decodeRgba = async png => {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 4);
  return data;
};

const createRuntime = ({ run }) => {
  const calls = { tensors: [], runs: 0 };
  const ort = {
    Tensor: class {
      constructor(type, data, dims) {
        this.type = type;
        this.data = data;
        this.dims = dims;
      }
    },
    InferenceSession: {
      create: async () => ({
        inputNames: ['image', 'mask'],
        outputNames: ['output'],
        run: async inputs => {
          calls.runs += 1;
          calls.tensors.push(inputs);
          return run(inputs);
        },
      }),
    },
  };
  return { ort, calls };
};

const createService = async (t, { run, withModel = true } = {}) => {
  const directory = await mkdtemp(join(tmpdir(), 'atelier-lama-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const { ort, calls } = createRuntime({ run });
  const service = new LamaInpaintService(undefined, {
    directory,
    loadRuntime: async () => ort,
  });
  service.model = modelDefinition;
  const modelDirectory = join(directory, modelDefinition.directory);
  if (withModel) {
    await mkdir(modelDirectory, { recursive: true });
    await writeFile(join(modelDirectory, modelDefinition.files[0].name), modelBytes);
  }
  return { service, directory, modelDirectory, calls };
};

const imageWidth = 64;
const imageHeight = 64;
const originalPixel = (x, y) => [(x * 4) % 256, (y * 4) % 256, 128, 255];
const paintedMask = (x, y) => x >= 24 && x < 40 && y >= 24 && y < 40;

test('padReflect101 保留左侧与顶部原像素，仅向右和向下镜像补边', () => {
  const src = Buffer.from([1, 2, 3, 4]); // 2×2 单通道
  const out = padReflect101(src, 2, 2, 1, 6, 6);
  assert.deepEqual([...out], [
    1, 2, 1, 2, 1, 2,
    3, 4, 3, 4, 3, 4,
    1, 2, 1, 2, 1, 2,
    3, 4, 3, 4, 3, 4,
    1, 2, 1, 2, 1, 2,
    3, 4, 3, 4, 3, 4,
  ]);
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 6; x++) {
      assert.equal(out[y * 6 + x], src[reflect101Index(y, 2) * 2 + reflect101Index(x, 2)]);
    }
  }
});

test('padReflect101 处理单像素、奇数尺寸与非法参数边界', () => {
  const single = padReflect101(Buffer.from([7]), 1, 1, 1, 4, 3);
  assert.deepEqual([...single], Array(12).fill(7));

  const src = Buffer.from([10, 20, 30, 40, 50, 60]); // 3×2 单通道
  const out = padReflect101(src, 3, 2, 1, 7, 4);
  const expected = [];
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 7; x++) {
      expected.push(src[reflect101Index(y, 2) * 3 + reflect101Index(x, 3)]);
    }
  }
  assert.deepEqual([...out], expected);
  // 前 3 列与前 2 行保持原图
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 3; x++) assert.equal(out[y * 7 + x], src[y * 3 + x]);
  }

  const rgb = Buffer.from([1, 2, 3, 4, 5, 6]); // 2×1 RGB
  const rgbOut = padReflect101(rgb, 2, 1, 3, 4, 2);
  assert.deepEqual([...rgbOut], [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6]);

  assert.throws(() => padReflect101(src, 3, 2, 1, 2, 2), RangeError);
  assert.throws(() => padReflect101(src, 3, 2, 0, 4, 4), RangeError);
  assert.throws(() => padReflect101(src, 0, 2, 1, 4, 4), RangeError);
});

test('未下载模型调用 inpaint 抛 409', async t => {
  const { service } = await createService(t, { withModel: false, run: async () => ({}) });
  const image = await makeImage(imageWidth, imageHeight, originalPixel);
  const mask = await makeMask(imageWidth, imageHeight, paintedMask);
  await assert.rejects(service.inpaint(image, mask), error => error.status === 409 && /请先下载/.test(error.message));
});

test('已下载后 inpaint 传入归一化 512 张量，仅回写 mask > 127 的像素且未涂抹区比特不变', async t => {
  const { service, calls } = await createService(t, {
    run: async () => ({ output: { data: new Float32Array(512 * 512 * 3).fill(200) } }),
  });
  const image = await makeImage(imageWidth, imageHeight, originalPixel);
  const mask = await makeMask(imageWidth, imageHeight, paintedMask);

  const resultPng = await service.inpaint(image, mask);

  assert.equal(calls.runs, 1);
  const inputs = calls.tensors[0];
  assert.deepEqual(inputs.image.dims, [1, 3, 512, 512]);
  assert.equal(inputs.image.data.length, 512 * 512 * 3);
  for (const value of inputs.image.data) assert.ok(value >= 0 && value <= 1, `image value ${value}`);
  assert.deepEqual(inputs.mask.dims, [1, 1, 512, 512]);
  assert.equal(inputs.mask.data.length, 512 * 512);
  for (const value of inputs.mask.data) assert.ok(value === 0 || value === 1, `mask value ${value}`);

  const original = await decodeRgba(image);
  const restored = await decodeRgba(resultPng);
  assert.equal(restored.length, original.length);
  for (let y = 0; y < imageHeight; y++) {
    for (let x = 0; x < imageWidth; x++) {
      const index = (y * imageWidth + x) * 4;
      if (paintedMask(x, y)) {
        assert.deepEqual([...restored.subarray(index, index + 4)], [200, 200, 200, 255], `painted (${x},${y})`);
      } else {
        assert.deepEqual([...restored.subarray(index, index + 4)], [...original.subarray(index, index + 4)], `untouched (${x},${y})`);
      }
    }
  }
});

test('空 mask 直接返回原图且不调用模型', async t => {
  const { service, calls } = await createService(t, {
    run: async () => {
      throw new Error('空 mask 不应调用模型');
    },
  });
  const image = await makeImage(imageWidth, imageHeight, originalPixel);
  const mask = await makeMask(imageWidth, imageHeight, () => false);

  const resultPng = await service.inpaint(image, mask);

  assert.equal(calls.runs, 0);
  const original = await decodeRgba(image);
  const restored = await decodeRgba(resultPng);
  assert.deepEqual([...restored], [...original]);
});

test('并发 inpaint 抛 409', async t => {
  let releaseRun;
  const runGate = new Promise(resolve => { releaseRun = resolve; });
  const { service } = await createService(t, {
    run: async () => {
      await runGate;
      return { output: { data: new Float32Array(512 * 512 * 3).fill(200) } };
    },
  });
  const image = await makeImage(imageWidth, imageHeight, originalPixel);
  const mask = await makeMask(imageWidth, imageHeight, paintedMask);

  const first = service.inpaint(image, mask);
  await assert.rejects(service.inpaint(image, mask), error => error.status === 409 && /已有图片/.test(error.message));
  releaseRun();
  await first;
  assert.equal(service.busy, false);
});

test('deleteModel 仅删除注册表文件与 .download，不误删同目录其他文件', async t => {
  const { service, modelDirectory } = await createService(t);
  const modelPath = join(modelDirectory, 'lama_fp32.onnx');
  const partialPath = `${modelPath}.download`;
  const keepPath = join(modelDirectory, 'keep.txt');
  await writeFile(partialPath, modelBytes.subarray(0, 8));
  await writeFile(keepPath, 'keep');

  await service.deleteModel();

  await assert.rejects(stat(modelPath), { code: 'ENOENT' });
  await assert.rejects(stat(partialPath), { code: 'ENOENT' });
  assert.equal(await readFile(keepPath, 'utf8'), 'keep');
  assert.equal(service.session, null);
  const status = await service.status();
  assert.equal(status.downloaded, false);
  assert.equal(status.stage, 'missing');
});

test('网关 /api/comic-inpaint/* 校验 LAN Cookie、跨站 Origin 并返回状态字段', async t => {
  const { service, directory } = await createService(t, { withModel: false, run: async () => ({}) });
  const configFile = join(directory, 'lan-access.json');
  const invoke = async (path, { method, headers = {}, remoteAddress = '127.0.0.1' } = {}) => {
    const req = Readable.from([]);
    req.setTimeout = () => {};
    req.method = method || (path.endsWith('/status') ? 'GET' : 'POST');
    req.headers = { host: 'localhost:3000', ...headers };
    req.socket = { remoteAddress };
    let code;
    let payload;
    const res = {
      writeHead: value => { code = value; },
      end: value => { payload = value ? JSON.parse(value.toString()) : null; },
    };
    await handleComicInpaintRequest(req, res, new URL(`http://localhost:3000${path}`), 'synthetic-secret', service, configFile);
    return { code, payload };
  };

  const unauthorized = await invoke('/api/comic-inpaint/status', { remoteAddress: '192.168.1.2' });
  assert.equal(unauthorized.code, 401);
  assert.equal(unauthorized.payload.code, 'LAN_ACCESS_REQUIRED');

  const crossSite = await invoke('/api/comic-inpaint/download', {
    headers: { origin: 'http://evil.example' },
  });
  assert.equal(crossSite.code, 403);

  const status = await invoke('/api/comic-inpaint/status');
  assert.equal(status.code, 200);
  assert.equal(status.payload.available, true);
  assert.equal(status.payload.model, LAMA_INPAINT_MODEL.id);
  assert.equal(status.payload.label, LAMA_INPAINT_MODEL.label);
  assert.equal(status.payload.downloaded, false);
  assert.equal(status.payload.stage, 'missing');
  assert.equal(status.payload.receivedBytes, 0);
  assert.equal(status.payload.totalBytes, modelDefinition.files[0].size);
  assert.equal(status.payload.busy, false);
  assert.equal(status.payload.error, null);
});

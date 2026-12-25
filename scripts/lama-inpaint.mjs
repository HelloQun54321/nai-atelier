import { stat, unlink } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import sharp from 'sharp';
import { LAMA_INPAINT_MODEL } from '../services/comicInpaintModels.mjs';
import { downloadTaggerFile, fileSize, verifiedFile } from './tagger-model-download.mjs';

const problem = (message, status = 400) => Object.assign(new Error(message), { status });
const PATCH_SIZE = 512;
const MAX_INPUT_PIXELS = 25_000_000;

/** 101 边缘反射索引：越界索引按周期镜像回合法像素范围。 */
export function reflect101Index(i, size) {
  if (size <= 1) return 0;
  const period = size * 2 - 2;
  const offset = ((i % period) + period) % period;
  return offset < size ? offset : period - offset;
}

/** 保留左侧与顶部原像素，仅向右和向下镜像补边至目标尺寸。 */
export function padReflect101(src, srcW, srcH, channels, dstW, dstH) {
  if (channels < 1 || srcW < 1 || srcH < 1 || dstW < srcW || dstH < srcH) throw new RangeError('无效的镜像补边尺寸');
  const out = typeof Buffer !== 'undefined' && Buffer.isBuffer(src)
    ? Buffer.alloc(dstW * dstH * channels)
    : new src.constructor(dstW * dstH * channels);
  const xMap = new Uint16Array(dstW);
  for (let x = 0; x < dstW; x++) xMap[x] = x < srcW ? x : reflect101Index(x, srcW);
  const rowBytes = srcW * channels;
  for (let y = 0; y < dstH; y++) {
    const sourceRow = (y < srcH ? y : reflect101Index(y, srcH)) * srcW * channels;
    const targetRow = y * dstW * channels;
    out.set(src.subarray(sourceRow, sourceRow + rowBytes), targetRow);
    for (let x = srcW; x < dstW; x++) {
      const from = sourceRow + xMap[x] * channels;
      const to = targetRow + x * channels;
      for (let channel = 0; channel < channels; channel++) out[to + channel] = src[from + channel];
    }
  }
  return out;
}

/** 区域最大值（box-max）下采样 mask：目标像素覆盖的源区间内任一像素 > 127 即置 1，细笔刷不断线。 */
export function downsampleMaskBoxMax(src, srcW, srcH, dstW, dstH) {
  if (srcW < 1 || srcH < 1 || dstW < 1 || dstH < 1) throw new RangeError('无效的下采样尺寸');
  const out = new Uint8Array(dstW * dstH);
  for (let dy = 0; dy < dstH; dy++) {
    const sy0 = Math.min(srcH - 1, Math.floor((dy * srcH) / dstH));
    const sy1 = Math.min(srcH, Math.max(sy0 + 1, Math.ceil(((dy + 1) * srcH) / dstH)));
    for (let dx = 0; dx < dstW; dx++) {
      const sx0 = Math.min(srcW - 1, Math.floor((dx * srcW) / dstW));
      const sx1 = Math.min(srcW, Math.max(sx0 + 1, Math.ceil(((dx + 1) * srcW) / dstW)));
      let filled = 0;
      for (let sy = sy0; sy < sy1 && !filled; sy++) {
        const row = sy * srcW;
        for (let sx = sx0; sx < sx1; sx++) {
          if (src[row + sx] > 127) {
            filled = 1;
            break;
          }
        }
      }
      out[dy * dstW + dx] = filled;
    }
  }
  return out;
}

/** 旧版 ONNX Runtime 不识别 `extra` 选项时返回 true；其余创建失败不得盲目重试。 */
const isUnsupportedExtraOptionError = error => {
  const message = String(error?.message || '');
  if (/\bextra\b/i.test(message)) return true;
  return /unknown|unrecogni[sz]ed|unsupported|invalid/i.test(message) && /option|key|field|propert|argument/i.test(message);
};

export class LamaInpaintService {
  constructor(remoteFetch, options = {}) {
    this.remoteFetch = remoteFetch;
    this.directory = options.directory || join(process.env.NAI_RESOURCE_ROOT || join(process.cwd(), 'local-cache'), 'models');
    this.loadRuntime = options.loadRuntime || (() => import('onnxruntime-node'));
    this.model = LAMA_INPAINT_MODEL;
    this.session = null;
    this.ort = null;
    this.initializing = null;
    this.busy = false;
    this.changing = false;
    this.download = null;
    this.job = null;
    this.verifications = new Map();
  }

  async isVerified(file) {
    const path = join(this.directory, this.model.directory, file.name);
    let info;
    try { info = await stat(path); } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    const signature = `${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
    const cached = this.verifications.get(path);
    if (cached?.signature === signature) return cached.promise;
    const promise = verifiedFile(path, file).catch(error => { this.verifications.delete(path); throw error; });
    this.verifications.set(path, { signature, promise });
    return promise;
  }

  async modelVerified() {
    const valid = await Promise.all(this.model.files.map(file => this.isVerified(file)));
    return valid.every(Boolean);
  }

  async partialBytes() {
    const sizes = await Promise.all(this.model.files.map(async file => {
      if (await this.isVerified(file)) return file.size;
      return Math.min(file.size, await fileSize(join(this.directory, this.model.directory, `${file.name}.download`)));
    }));
    return sizes.reduce((sum, size) => sum + size, 0);
  }

  async status() {
    const totalBytes = this.model.files.reduce((sum, file) => sum + file.size, 0);
    const downloaded = await this.modelVerified();
    const partial = downloaded ? totalBytes : await this.partialBytes();
    const job = this.job;
    let stage;
    let receivedBytes;
    let error = null;
    if (downloaded) {
      stage = 'ready';
      receivedBytes = totalBytes;
    } else if (this.download && job) {
      stage = job.stage === 'verifying' ? 'verifying' : 'downloading';
      receivedBytes = job.receivedBytes;
    } else if (job?.stage === 'paused' || job?.stage === 'error') {
      stage = job.stage;
      receivedBytes = job.receivedBytes;
      error = stage === 'error' ? job.error || null : null;
    } else {
      stage = partial > 0 ? 'paused' : 'missing';
      receivedBytes = partial;
    }
    return {
      available: true,
      model: this.model.id,
      label: this.model.label,
      downloaded,
      stage,
      receivedBytes,
      totalBytes,
      busy: this.busy || this.changing,
      error,
    };
  }

  startDownload() {
    if (this.changing || this.initializing) throw problem('正在管理 LaMa 修复模型，请稍候', 409);
    if (this.busy) throw problem('LaMa 正在处理图片，请完成后再下载模型', 409);
    if (this.download) return this.download.promise;
    const model = this.model;
    const controller = new AbortController();
    const task = { controller, promise: null };
    this.download = task;
    const job = { stage: 'downloading', receivedBytes: 0, error: '' };
    this.job = job;
    task.promise = (async () => {
      let completed = 0;
      for (const file of model.files) {
        await downloadTaggerFile({
          model, file, directory: join(this.directory, model.directory), fetchRemote: this.remoteFetch,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20 * 60 * 1000)]),
          onProgress: (bytes, stage) => {
            job.receivedBytes = completed + bytes;
            job.stage = stage === 'verifying' ? 'verifying' : 'downloading';
          },
        });
        completed += file.size;
      }
      job.receivedBytes = completed;
      job.stage = 'ready';
      job.error = '';
    })().catch(async error => {
      job.stage = controller.signal.aborted ? 'paused' : 'error';
      job.error = controller.signal.aborted ? '' : ['TimeoutError', 'AbortError'].includes(error.name) ? '模型下载超时或连接中断，点击继续下载可续传'
        : error.code === 'ENOSPC' ? '磁盘空间不足，请释放空间后继续下载'
        : ['EACCES', 'EPERM'].includes(error.code) ? '模型缓存目录没有写入权限'
        : error.message === 'fetch failed' ? '无法连接 Hugging Face，请检查网络或代理后继续下载' : error.message || '模型下载失败';
      const remaining = await this.partialBytes().catch(() => null);
      if (remaining !== null) job.receivedBytes = remaining;
      throw problem(controller.signal.aborted ? '模型下载已暂停，请继续下载' : job.error, error.status || 503);
    }).finally(() => { if (this.download === task) this.download = null; });
    // 下载在设置页后台进行，不持有 HTTP 请求，也不让失败变成未处理拒绝。
    task.promise.catch(() => {});
    return task.promise;
  }

  async pauseDownload() {
    const task = this.download;
    if (!task) return;
    task.controller.abort();
    await task.promise.catch(() => {});
  }

  async deleteModel() {
    if (this.busy || this.changing || this.initializing) throw problem('LaMa 修复模型正在使用，请完成后再删除', 409);
    const model = this.model;
    const directoryRoot = `${resolve(this.directory)}${sep}`;
    const modelDirectory = resolve(this.directory, model.directory);
    if (!modelDirectory.startsWith(directoryRoot)) throw problem('模型缓存路径无效');
    const modelRoot = `${modelDirectory}${sep}`;
    const paths = model.files.flatMap(file => {
      const path = join(modelDirectory, file.name);
      return [path, `${path}.download`];
    });
    // 仅允许删除注册表内的模型文件与续传副本，目录中的其他内容保持不变。
    if (paths.some(path => !resolve(path).startsWith(modelRoot))) throw problem('模型缓存路径无效');
    this.changing = true;
    try {
      if (this.download) await this.pauseDownload();
      await this.dispose();
      await Promise.allSettled(paths.map(path => this.verifications.get(path)?.promise));
      for (const path of paths) await unlink(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
    } finally {
      this.job = null;
      for (const path of paths) this.verifications.delete(path);
      this.changing = false;
    }
  }

  /** 释放已加载的 ONNX 会话；下次 inpaint 会按需重新初始化。 */
  async dispose() {
    const session = this.session;
    this.session = null;
    this.ort = null;
    await Promise.resolve(session?.release?.()).catch(() => {});
  }

  async init() {
    if (this.session) return this.session;
    if (this.initializing) return this.initializing;
    this.initializing = (async () => {
      if (!(await this.modelVerified())) throw problem('请先下载 LaMa 修复模型', 409);
      const ort = await this.loadRuntime();
      const modelPath = join(this.directory, this.model.directory, this.model.files[0].name);
      let session;
      try {
        session = await ort.InferenceSession.create(modelPath, {
          executionProviders: ['cpu'],
          extra: { session: { set_denormal_as_zero: '1' } },
        });
      } catch (error) {
        // 仅旧版 ONNX Runtime 不支持 extra session 配置时回退默认 CPU 会话，其余失败直接抛出。
        if (!isUnsupportedExtraOptionError(error)) throw error;
        session = await ort.InferenceSession.create(modelPath, { executionProviders: ['cpu'] });
      }
      this.ort = ort;
      this.session = session;
      return session;
    })().finally(() => { this.initializing = null; });
    return this.initializing;
  }

  async inpaint(imageBuffer, maskBuffer) {
    if (this.busy || this.changing) throw problem('已有图片正在处理，请稍候', 409);
    this.busy = true;
    try {
      if (!(await this.modelVerified())) throw problem('请先下载 LaMa 修复模型', 409);
      const session = await this.init();
      const ort = this.ort;
      let image;
      let maskDecoded;
      try {
        image = await sharp(imageBuffer, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS })
          .rotate()
          .toColorspace('srgb')
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        maskDecoded = await sharp(maskBuffer, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS })
          .resize(image.info.width, image.info.height, { fit: 'fill', kernel: sharp.kernel.nearest })
          .flatten({ background: '#000000' })
          .toColorspace('b-w')
          .raw()
          .toBuffer({ resolveWithObject: true });
      } catch {
        throw problem('图片或蒙版内容无效', 400);
      }
      const width = image.info.width;
      const height = image.info.height;
      if (image.info.channels !== 4 || image.data.length !== width * height * 4) throw problem('图片或蒙版内容无效', 400);
      const maskChannels = maskDecoded.info.channels;
      const mask = new Uint8Array(width * height);
      for (let index = 0; index < mask.length; index++) mask[index] = maskDecoded.data[index * maskChannels] > 127 ? 255 : 0;

      let bx0 = width;
      let by0 = height;
      let bx1 = -1;
      let by1 = -1;
      for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          if (!mask[row + x]) continue;
          if (x < bx0) bx0 = x;
          if (x > bx1) bx1 = x;
          if (y < by0) by0 = y;
          if (y > by1) by1 = y;
        }
      }
      if (bx1 < 0) return sharp(image.data, { raw: { width, height, channels: 4 } }).png().toBuffer();

      const bw = bx1 - bx0 + 1;
      const bh = by1 - by0 + 1;
      const padding = Math.max(32, Math.round(Math.max(bw, bh) * 0.3));
      const x0 = Math.max(0, bx0 - padding);
      const y0 = Math.max(0, by0 - padding);
      const x1 = Math.min(width, bx1 + 1 + padding);
      const y1 = Math.min(height, by1 + 1 + padding);
      const cropW = x1 - x0;
      const cropH = y1 - y0;
      const scale = Math.min(1, PATCH_SIZE / Math.max(cropW, cropH));
      const cw = Math.max(1, Math.min(PATCH_SIZE, Math.round(cropW * scale)));
      const ch = Math.max(1, Math.min(PATCH_SIZE, Math.round(cropH * scale)));

      const cropMask = new Uint8Array(cropW * cropH);
      for (let y = 0; y < cropH; y++) {
        const start = (y0 + y) * width + x0;
        cropMask.set(mask.subarray(start, start + cropW), y * cropW);
      }
      // 纯 JS 区域最大值下采样，避免 nearest 把细笔刷 mask 丢成空蒙版。
      const binaryMask = downsampleMaskBoxMax(cropMask, cropW, cropH, cw, ch);
      if (binaryMask.indexOf(1) < 0) return sharp(image.data, { raw: { width, height, channels: 4 } }).png().toBuffer();
      const cropRgb = await sharp(image.data, { raw: { width, height, channels: 4 } })
        .extract({ left: x0, top: y0, width: cropW, height: cropH })
        .resize(cw, ch, { fit: 'fill', kernel: sharp.kernel.cubic })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (cropRgb.info.channels !== 3 || cropRgb.data.length !== cw * ch * 3) throw new Error('图片裁剪预处理失败');

      const paddedImage = padReflect101(cropRgb.data, cw, ch, 3, PATCH_SIZE, PATCH_SIZE);
      const paddedMask = padReflect101(binaryMask, cw, ch, 1, PATCH_SIZE, PATCH_SIZE);
      const plane = PATCH_SIZE * PATCH_SIZE;
      const imagePixels = new Float32Array(plane * 3);
      const maskPixels = new Float32Array(plane);
      for (let index = 0; index < plane; index++) {
        imagePixels[index] = paddedImage[index * 3] / 255;
        imagePixels[plane + index] = paddedImage[index * 3 + 1] / 255;
        imagePixels[2 * plane + index] = paddedImage[index * 3 + 2] / 255;
        maskPixels[index] = paddedMask[index] ? 1 : 0;
      }

      const inputNames = Array.from(session.inputNames || []);
      const imageInputName = inputNames.find(name => String(name).toLowerCase() === 'image') || inputNames[0];
      const maskInputName = inputNames.find(name => String(name).toLowerCase() === 'mask') || inputNames[1] || inputNames[0];
      const output = await session.run({
        [imageInputName]: new ort.Tensor('float32', imagePixels, [1, 3, PATCH_SIZE, PATCH_SIZE]),
        [maskInputName]: new ort.Tensor('float32', maskPixels, [1, 1, PATCH_SIZE, PATCH_SIZE]),
      });
      const outputNames = Array.from(session.outputNames || []);
      const outputData = output?.[outputNames[0]]?.data;
      if (!outputData || outputData.length !== plane * 3) throw new Error('LaMa 模型输出尺寸不匹配');
      let maxValue = 0;
      for (let index = 0; index < outputData.length; index++) {
        if (outputData[index] > maxValue) maxValue = outputData[index];
      }
      // 仅 0..1 输出模型（且不是全黑）放缩到 0..255；0..255 模型下近黑图不得误放缩成纯白。
      const outputScale = maxValue > 0.05 && maxValue <= 1.001 ? 255 : 1;
      const toByte = value => {
        const scaled = Math.round(value * outputScale);
        return scaled < 0 ? 0 : scaled > 255 ? 255 : scaled;
      };
      const restoredData = new Uint8Array(cw * ch * 3);
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const source = y * PATCH_SIZE + x;
          const target = (y * cw + x) * 3;
          restoredData[target] = toByte(outputData[source]);
          restoredData[target + 1] = toByte(outputData[plane + source]);
          restoredData[target + 2] = toByte(outputData[2 * plane + source]);
        }
      }
      const restored = await sharp(restoredData, { raw: { width: cw, height: ch, channels: 3 } })
        .resize(cropW, cropH, { fit: 'fill', kernel: sharp.kernel.cubic })
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (restored.info.channels !== 3 || restored.data.length !== cropW * cropH * 3) throw new Error('LaMa 修复结果缩放失败');

      const pixels = Buffer.from(image.data);
      for (let y = 0; y < cropH; y++) {
        for (let x = 0; x < cropW; x++) {
          if (cropMask[y * cropW + x] <= 127) continue;
          const from = (y * cropW + x) * 3;
          const to = ((y0 + y) * width + (x0 + x)) * 4;
          pixels[to] = restored.data[from];
          pixels[to + 1] = restored.data[from + 1];
          pixels[to + 2] = restored.data[from + 2];
        }
      }
      return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
    } finally {
      this.busy = false;
    }
  }
}

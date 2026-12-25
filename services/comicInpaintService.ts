export interface ComicInpaintModelStatus {
  available: boolean;
  model: string;
  label: string;
  downloaded: boolean;
  stage: 'missing' | 'downloading' | 'verifying' | 'ready' | 'paused' | 'error';
  receivedBytes: number;
  totalBytes: number;
  busy: boolean;
  error: string | null;
}

const fallbackStatus = (): ComicInpaintModelStatus => ({
  available: false,
  model: 'Carve/LaMa-ONNX',
  label: 'LaMa 智能消除',
  downloaded: false,
  stage: 'missing',
  receivedBytes: 0,
  totalBytes: 208044816,
  busy: false,
  error: null,
});

const parseJson = async (response: Response) => {
  const payload = await response.json().catch(() => null) as { error?: string; code?: string } | null;
  if (response.status === 401 && payload?.code === 'LAN_ACCESS_REQUIRED') {
    window.dispatchEvent(new CustomEvent('nai-lan-access-required'));
  }
  if (!response.ok) throw Object.assign(new Error(payload?.error || `LaMa 智能消除请求失败 (${response.status})`), { status: response.status });
  if (!payload || typeof payload !== 'object') throw new Error('LaMa 修复模型状态响应无效');
  return payload as unknown as ComicInpaintModelStatus;
};

export const getComicInpaintStatus = async (): Promise<ComicInpaintModelStatus> => {
  let response: Response;
  try {
    response = await fetch('/api/comic-inpaint/status', { cache: 'no-store' });
  } catch {
    return fallbackStatus();
  }
  if (response.status === 404) return fallbackStatus();
  return parseJson(response);
};

const control = async (action: 'download' | 'pause' | 'delete'): Promise<ComicInpaintModelStatus> => {
  const response = await fetch(`/api/comic-inpaint/${action}`, { method: 'POST' });
  return parseJson(response);
};

export const startComicInpaintDownload = (): Promise<ComicInpaintModelStatus> => control('download');
export const pauseComicInpaintDownload = (): Promise<ComicInpaintModelStatus> => control('pause');
export const deleteComicInpaintModel = (): Promise<ComicInpaintModelStatus> => control('delete');

export const eraseComicRegionWithLama = async (imageBlob: Blob, maskBlob: Blob): Promise<Blob> => {
  const form = new FormData();
  form.append('image', imageBlob, 'image.png');
  form.append('mask', maskBlob, 'mask.png');
  const response = await fetch('/api/comic-inpaint/erase', { method: 'POST', body: form });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string; code?: string } | null;
    if (response.status === 401 && payload?.code === 'LAN_ACCESS_REQUIRED') {
      window.dispatchEvent(new CustomEvent('nai-lan-access-required'));
    }
    const tooLarge = response.status === 413 || payload?.error === 'Request body is too large';
    const message = tooLarge
      ? '图片体积超过 20 MB 上限，无法执行智能消除'
      : payload?.error || `LaMa 智能消除失败 (${response.status})`;
    throw new Error(message);
  }
  return response.blob();
};

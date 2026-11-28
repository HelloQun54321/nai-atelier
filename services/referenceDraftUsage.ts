import { LabWorkspaceSession, NAIParams, VibeAsset } from '../types';
import { t } from './i18n';

export interface ReferenceUsageReport {
  sources: string[];
  unreadableSources: string[];
}

export const EMPTY_REFERENCE_USAGE: ReferenceUsageReport = { sources: [], unreadableSources: [] };

export function mergeReferenceUsage(...reports: Array<ReferenceUsageReport | null | undefined>): ReferenceUsageReport {
  const sources: string[] = [];
  const unreadableSources: string[] = [];
  for (const report of reports) {
    if (!report) continue;
    for (const source of report.sources || []) {
      if (source && !sources.includes(source)) sources.push(source);
    }
    for (const source of report.unreadableSources || []) {
      if (source && !unreadableSources.includes(source)) unreadableSources.push(source);
    }
  }
  return { sources, unreadableSources };
}

export function hasReferenceUsage(report: ReferenceUsageReport | null | undefined): boolean {
  return Boolean(report && (report.sources.length > 0 || report.unreadableSources.length > 0));
}

function collectBrowserDraftCandidates(params: NAIParams): {
  candidates: Array<{ params?: Partial<NAIParams>; source: string }>;
  unreadable: boolean;
} {
  const candidates: Array<{ params?: Partial<NAIParams>; source: string }> = [
    { params, source: '当前实验室草稿' },
  ];
  const pushWorkspace = (value: Partial<LabWorkspaceSession> | null) => {
    candidates.push({ params: value?.textToImage?.params, source: '本浏览器的实验室草稿' });
    for (const mode of ['image-to-image', 'inpaint', 'outpaint'] as const) {
      candidates.push({ params: value?.edits?.[mode]?.params, source: '本浏览器的实验室草稿' });
    }
  };
  const parse = (raw: string | null) => {
    if (raw === null) return null;
    const value = JSON.parse(raw);
    if (value !== null && (typeof value !== 'object' || Array.isArray(value))) throw new Error();
    return value;
  };
  let unreadable = false;
  try {
    for (const storage of [sessionStorage, localStorage]) {
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (key?.startsWith('nai-lab-workspace-v1:')) pushWorkspace(parse(storage.getItem(key)));
      }
    }
    candidates.push({ params: parse(sessionStorage.getItem('nai_pending_import'))?.params, source: '待导入配置' });
    candidates.push({ params: parse(sessionStorage.getItem('nai_last_copied_image'))?.data?.params, source: '最后复制图片的配置' });
    const backup = parse(localStorage.getItem('nai-update-lab-drafts'));
    if (backup !== null) {
      if (typeof backup.savedAt !== 'number' || !backup.entries || typeof backup.entries !== 'object' || Array.isArray(backup.entries)) {
        throw new Error();
      }
      if (Date.now() - backup.savedAt <= 24 * 60 * 60 * 1000) {
        for (const [key, value] of Object.entries(backup.entries)) {
          if (key.startsWith('nai-lab-workspace-v1:')) {
            if (typeof value !== 'string') throw new Error();
            pushWorkspace(parse(value));
          }
        }
      }
    }
  } catch {
    unreadable = true;
  }
  return { candidates, unreadable };
}

export function collectVibeDraftUsage(params: NAIParams, asset: VibeAsset, encodingId?: string): ReferenceUsageReport {
  const knownEncodings = new Set(asset.encodings.map(item => item.id));
  const { candidates, unreadable } = collectBrowserDraftCandidates(params);
  const sources: string[] = [];
  for (const candidate of candidates) {
    const matched = Array.isArray(candidate.params?.vibes?.slots) && candidate.params!.vibes!.slots.some(
      slot => slot.vibeId === asset.id && (!encodingId || !knownEncodings.has(slot.encodingId) || slot.encodingId === encodingId),
    );
    if (matched && !sources.includes(candidate.source)) sources.push(candidate.source);
  }
  return { sources, unreadableSources: unreadable ? ['浏览器草稿'] : [] };
}

export function collectCharacterReferenceDraftUsage(params: NAIParams, assetId: string): ReferenceUsageReport {
  const { candidates, unreadable } = collectBrowserDraftCandidates(params);
  const sources: string[] = [];
  for (const candidate of candidates) {
    const matched = Array.isArray(candidate.params?.characterReferences?.slots)
      && candidate.params!.characterReferences!.slots.some(slot => slot.assetId === assetId);
    if (matched && !sources.includes(candidate.source)) sources.push(candidate.source);
  }
  return { sources, unreadableSources: unreadable ? ['浏览器草稿'] : [] };
}

export function formatReferenceSources(sources: string[]): string {
  return sources.map(source => t(source)).join('、');
}

export function isReferenceBlockConflict(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const status = (error as { status?: number }).status;
  const code = (error as { code?: string }).code;
  if (status !== 409) return false;
  if (code === 'vibe_delete_busy') return false;
  return /引用|无法核对|资料损坏/.test(error.message);
}

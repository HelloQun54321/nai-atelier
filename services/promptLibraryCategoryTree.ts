import type { PromptChain } from '../types';
import { api } from './api';
import { publishWorkspaceSync } from './workspaceSync';
import { isCustomChainTag } from './chainTags';
import { getDirectoryDescendantIds, getDirectoryPath, validateDirectoryTree } from './directoryTree.mjs';
import { readPromptLibraryTagNames } from './promptLibraryTags';

export interface PromptLibraryCategoryTreeNode { id: string; name: string; parentId: string | null }
export interface PromptLibraryCategoryTreeState { revision: number; nodes: PromptLibraryCategoryTreeNode[] }

/** 组合文件夹内置根：不可删除、改名或移成子目录；自定义角色投影为夹内组合卡片，不另建子文件夹。 */
export const PROMPT_LIBRARY_CHARACTER_ROOT = '角色';

export interface PromptLibraryCategoryActionFailedItem {
  id: string;
  status: number;
  error: string;
}

export interface PromptLibraryCategoryActionResult {
  ok: boolean;
  tree: PromptLibraryCategoryTreeState;
  completedIds: string[];
  failedItems: PromptLibraryCategoryActionFailedItem[];
}

export const emptyPromptLibraryCategoryTree = (): PromptLibraryCategoryTreeState => ({ revision: 0, nodes: [] });

export const defaultPromptLibraryCategoryTree = (revision = 0): PromptLibraryCategoryTreeState => readPromptLibraryCategoryTree({
  revision,
  nodes: [{ id: PROMPT_LIBRARY_CHARACTER_ROOT, name: PROMPT_LIBRARY_CHARACTER_ROOT, parentId: null }],
});

function ensureCharacterRoot(nodes: PromptLibraryCategoryTreeNode[]): PromptLibraryCategoryTreeNode[] {
  const rootNode: PromptLibraryCategoryTreeNode = {
    id: PROMPT_LIBRARY_CHARACTER_ROOT,
    name: PROMPT_LIBRARY_CHARACTER_ROOT,
    parentId: null,
  };
  const others = nodes
    .filter(node => node.id !== PROMPT_LIBRARY_CHARACTER_ROOT)
    .map(node => ({ ...node }));
  return [rootNode, ...others];
}

/** 落库保留全部合法自定义文件夹，并确保内置根「角色」始终位于顶层且不重复。 */
export const normalizeStoredPromptLibraryCategoryTree = (state: PromptLibraryCategoryTreeState): PromptLibraryCategoryTreeState => {
  const valid = readPromptLibraryCategoryTree(state);
  return readPromptLibraryCategoryTree({
    revision: valid.revision,
    nodes: ensureCharacterRoot(valid.nodes),
  });
};

export const promptLibraryCategoryLabel = (tree: PromptLibraryCategoryTreeState | undefined, name: string): string => tree ? getDirectoryPath(tree.nodes, name).map(node => node.name).join(' / ') || name : name;

const CHARACTER_CATALOG_MARKER = '__character_catalog__';

/** 角色库自定义角色（排除词库覆写），用于投影成「角色」夹内的组合卡片。 */
export function listPromptLibraryCustomCharacters(chains: PromptChain[]): Array<{ id: string; name: string }> {
  return chains
    .filter(chain => chain.type === 'character' && !chain.guestHidden && !chain.tags?.includes(CHARACTER_CATALOG_MARKER))
    .map(chain => ({ id: chain.id, name: String(chain.name || '').trim() }))
    .filter(character => character.name && isCustomChainTag(character.name) && !/[,，\r\n]/.test(character.name));
}

/** 分类名沿用标签身份；只增加层级，不替换既有组合归属。 */
export function readPromptLibraryCategoryTree(value: unknown): PromptLibraryCategoryTreeState {
  const state = value as Partial<PromptLibraryCategoryTreeState> | null;
  if (!state || !Number.isSafeInteger(state.revision) || Number(state.revision) < 0 || !Array.isArray(state.nodes)) throw new Error('组合分类树无效');
  const nodes = state.nodes.map(node => {
    if (!node || typeof node.name !== 'string' || node.id !== node.name || !(node.parentId === null || typeof node.parentId === 'string')) throw new Error('组合分类节点无效');
    if (!isCustomChainTag(node.name)) throw new Error('组合分类节点无效');
    const name = node.name.trim();
    const parentId = node.parentId === null ? null : node.parentId.trim();
    return { id: name, name, parentId };
  });
  validateDirectoryTree(nodes);
  return { revision: state.revision as number, nodes };
}

/**
 * 组合分类树投影：以 `stored.nodes` 为事实源保留全部用户自建文件夹及层级，
 * 并确保内置根「角色」始终在首位、不重复。
 * 自定义角色不进目录树，由浏览层投影为「角色」夹内组合卡片；
 * 也不会把组合卡上的任意自由标签扩成文件夹（防止删夹后幽灵复生）。
 */
export function projectPromptLibraryCategoryTree(
  _chains: PromptChain[],
  _names: string[],
  stored: PromptLibraryCategoryTreeState,
  _customCharacters?: Array<{ id: string; name: string }>,
): PromptLibraryCategoryTreeState {
  const revision = Number.isSafeInteger(stored?.revision) && Number(stored.revision) >= 0 ? Number(stored.revision) : 0;
  const rawNodes = Array.isArray(stored?.nodes) ? stored.nodes : [];
  const seen = new Set<string>();
  const nodes: PromptLibraryCategoryTreeNode[] = [];
  for (const item of rawNodes) {
    if (!item || typeof item.name !== 'string') continue;
    const name = item.name.trim();
    if (!name || !isCustomChainTag(name) || seen.has(name) || name === PROMPT_LIBRARY_CHARACTER_ROOT) continue;
    seen.add(name);
    const parentId = typeof item.parentId === 'string' && item.parentId.trim() ? item.parentId.trim() : null;
    nodes.push({ id: name, name, parentId });
  }
  const validIds = new Set([PROMPT_LIBRARY_CHARACTER_ROOT, ...nodes.map(node => node.id)]);
  const normalized = ensureCharacterRoot(
    nodes.map(node => ({ ...node, parentId: node.parentId && validIds.has(node.parentId) ? node.parentId : null })),
  );
  return readPromptLibraryCategoryTree({ revision, nodes: normalized });
}

/** 合并到后代时先提升目标，随后将原节点的直接子项挂到目标，避免成环。 */
export function renamePromptLibraryCategory(tree: PromptLibraryCategoryTreeState, from: string, to: string): PromptLibraryCategoryTreeState {
  const state = readPromptLibraryCategoryTree(tree);
  const name = state.nodes.find(node => node.id === to)?.name || readPromptLibraryTagNames([to])[0];
  const source = state.nodes.find(node => node.id === from);
  if (!source) throw new Error('组合分类不存在');
  if (from === name) return state;
  const merge = state.nodes.some(node => node.id === name);
  const liftTarget = merge && getDirectoryDescendantIds(state.nodes, from).has(name);
  return readPromptLibraryCategoryTree({ ...state, nodes: state.nodes.filter(node => !merge || node.id !== from).map(node => {
    if (liftTarget && node.id === name) return { ...node, parentId: source.parentId };
    return { ...node, ...(node.id === from ? { id: name, name } : {}), ...(node.parentId === from ? { parentId: name } : {}) };
  }) });
}

/** 删除只解除本分类，直接子项提升一级；组合标签由现有管理流程处理。 */
export function removePromptLibraryCategory(tree: PromptLibraryCategoryTreeState, id: string): PromptLibraryCategoryTreeState {
  const state = readPromptLibraryCategoryTree(tree);
  const parentId = state.nodes.find(node => node.id === id)?.parentId ?? null;
  return readPromptLibraryCategoryTree({ ...state, nodes: state.nodes.filter(node => node.id !== id).map(node => node.parentId === id ? { ...node, parentId } : node) });
}

export async function loadPromptLibraryCategoryTree(signal?: AbortSignal): Promise<PromptLibraryCategoryTreeState> {
  return readPromptLibraryCategoryTree(await api.get('/prompt-library-category-tree', { cache: 'no-store', signal }));
}

export async function savePromptLibraryCategoryTree(state: PromptLibraryCategoryTreeState): Promise<PromptLibraryCategoryTreeState> {
  const saved = readPromptLibraryCategoryTree(await api.put('/prompt-library-category-tree', normalizeStoredPromptLibraryCategoryTree(readPromptLibraryCategoryTree(state))));
  publishWorkspaceSync('prompt-library-dirs');
  return saved;
}

async function runPromptLibraryCategoryAction(payload: Record<string, unknown>): Promise<PromptLibraryCategoryActionResult> {
  const response = await api.post('/prompt-library-category-tree/actions', payload) as Partial<PromptLibraryCategoryActionResult>;
  const tree = readPromptLibraryCategoryTree(response?.tree);
  const completedIds = Array.isArray(response?.completedIds)
    ? response.completedIds.filter((id): id is string => typeof id === 'string')
    : [];
  const failedItems = Array.isArray(response?.failedItems)
    ? response.failedItems.filter((item): item is PromptLibraryCategoryActionFailedItem => (
      Boolean(item && typeof item.id === 'string' && typeof item.status === 'number' && typeof item.error === 'string')
    ))
    : [];
  publishWorkspaceSync('prompt-library-dirs');
  return {
    ok: response?.ok === true && failedItems.length === 0,
    tree,
    completedIds,
    failedItems,
  };
}

export function createPromptLibraryCategory(name: string, parentId: string | null): Promise<PromptLibraryCategoryActionResult> {
  return runPromptLibraryCategoryAction({ action: 'create', name, parentId });
}

export function updatePromptLibraryCategory(id: string, patch: { name?: string; parentId?: string | null }): Promise<PromptLibraryCategoryActionResult> {
  return runPromptLibraryCategoryAction({ action: 'update', id, ...patch });
}

export function deletePromptLibraryCategory(id: string): Promise<PromptLibraryCategoryActionResult> {
  return runPromptLibraryCategoryAction({ action: 'delete', id });
}

export function updatePromptLibraryCategoryMemberships(
  itemIds: string[],
  addDirectoryIds: string[],
  removeDirectoryIds: string[],
): Promise<PromptLibraryCategoryActionResult> {
  return runPromptLibraryCategoryAction({ action: 'memberships', itemIds, addDirectoryIds, removeDirectoryIds });
}

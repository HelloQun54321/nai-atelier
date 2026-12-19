import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Folder, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { PromptChain } from '../types';
import { flattenDirectoryTree, type DirectoryTreeNode } from '../services/directoryTree.mjs';
import { getCustomChainTags } from '../services/chainTags';
import { t, useLanguage } from '../services/i18n';
import { resetPromptLibraryDirectories } from '../services/promptLibraryDirectories';
import {
  getPromptLibraryDirectoryPath,
  getPromptLibraryDirectoryPurpose,
  getPromptLibraryEntryDirectoryIds,
  isPromptLibraryFragmentEntry,
  PROMPT_LIBRARY_PURPOSE_FROM_DIRECTORY,
  type PromptLibraryTreeState,
} from '../services/promptLibraryTree.mjs';
import { normalizePromptPurposeId, PROMPT_PURPOSE_IDS, promptPurposeLabel } from '../services/promptPurposes.mjs';
import { isPromptLibraryCharacterProjection, librarySectionOf } from '../services/promptLibraryEntries';
import { promptLibraryCategoryCounts } from '../services/promptLibraryCategories';
import {
  emptyPromptLibraryCategoryTree,
  listPromptLibraryCustomCharacters,
  PROMPT_LIBRARY_CHARACTER_ROOT,
  projectPromptLibraryCategoryTree,
  type PromptLibraryCategoryTreeState,
} from '../services/promptLibraryCategoryTree';
import { beginSidebarTransition, endSidebarTransition } from '../services/sidebarTransition';
import { useOptionalConfirmDialog } from './ConfirmDialog';
import { ToolbarButton } from './DesignSystem';
import { DirectoryNodeDialog } from './DirectoryNodeDialog';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { MobileBottomSheet } from './MobileUI';
import { PROMPT_LIBRARY_ENTRY_DRAG_TYPE, type PromptLibraryDirectorySelection } from './PromptLibraryDirectoryNavigation';
import { PROMPT_LIBRARY_COMBINATION_DRAG_TYPE, type PromptLibraryCategorySelection } from './PromptLibraryCategoryNavigation';

const DRIVES_PREFERENCE_KEY = 'nai-prompt-library-drives';
const FRAGMENT_BRANCHES_KEY = 'nai-prompt-library-directory-branches';
const CATEGORY_BRANCHES_KEY = 'nai-prompt-library-category-branches';
const FRAGMENT_DRAG_PREFIX = 'application/x-nai-prompt-dir-node-';
const CATEGORY_DRAG_PREFIX = 'application/x-nai-prompt-cat-node-';

type DriveState = { items: boolean; saved: boolean };

const readDrives = (): DriveState => {
  try {
    const raw = JSON.parse(localStorage.getItem(DRIVES_PREFERENCE_KEY) || '{}');
    return {
      items: typeof raw?.items === 'boolean' ? raw.items : true,
      saved: typeof raw?.saved === 'boolean' ? raw.saved : true,
    };
  } catch {
    return { items: true, saved: true };
  }
};

const readBranches = (key: string): Record<string, boolean> => {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    return value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'))
      : {};
  } catch {
    return {};
  }
};

const writeJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* 本端存储受限时保留会话内状态。 */ }
};

const isProtectedCategory = (id: string) => id === PROMPT_LIBRARY_CHARACTER_ROOT;

export interface PromptLibraryUnifiedNavigationProps {
  id?: string;
  scope: 'items' | 'saved';
  expanded: boolean;
  onRequestClose?: () => void;
  countsPending?: boolean;
  notify?: (message: string, type?: 'success' | 'error') => void;
  // C 盘：片段
  directories: PromptLibraryTreeState;
  fragmentEntries: PromptChain[];
  selectedDirectoryIds: string[];
  allDirectoriesSelected: boolean;
  fragmentUnclassified: boolean;
  onSelectDirectory: (selection: PromptLibraryDirectorySelection) => void;
  onCreateDirectory?: (parentId: string | null) => void;
  onRenameDirectory?: (id: string) => void;
  onDeleteDirectory?: (id: string) => void;
  onMoveDirectory?: (id: string, parentId: string | null) => void;
  onResetDirectories?: () => void;
  onDropEntries?: (ids: string[], targetDirectoryId: string) => Promise<void> | void;
  directoriesDisabled?: boolean;
  // D 盘：组合
  combinationChains: PromptChain[];
  customCharacters?: Array<{ id: string; name: string }>;
  categoryNames: string[];
  categoryTree?: PromptLibraryCategoryTreeState;
  selectedCategory: string | null;
  categoryUnclassified: boolean;
  onSelectCategory: (selection: PromptLibraryCategorySelection) => void;
  onCreateCategory?: (name: string, parentId: string | null) => Promise<void>;
  onUpdateCategory?: (id: string, patch: { name?: string; parentId?: string | null }) => Promise<void>;
  onDeleteCategory?: (id: string) => Promise<void>;
  onMoveCombinationsToCategory?: (ids: string[], targetCategoryId: string) => Promise<void>;
  categoriesDisabled?: boolean;
}

/** 提示词库统一双盘文件夹抽屉（片段 / 组合），复用全站 DirectoryTreeNavigation 外壳与 240ms 动画。 */
export function PromptLibraryUnifiedNavigation({
  id,
  scope,
  expanded,
  onRequestClose,
  countsPending = false,
  notify,
  directories,
  fragmentEntries,
  selectedDirectoryIds,
  allDirectoriesSelected,
  fragmentUnclassified,
  onSelectDirectory,
  onCreateDirectory,
  onRenameDirectory,
  onDeleteDirectory,
  onMoveDirectory,
  onResetDirectories,
  onDropEntries,
  directoriesDisabled = false,
  combinationChains,
  customCharacters: suppliedCharacters,
  categoryNames,
  categoryTree: suppliedCategoryTree,
  selectedCategory,
  categoryUnclassified,
  onSelectCategory,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onMoveCombinationsToCategory,
  categoriesDisabled = false,
}: PromptLibraryUnifiedNavigationProps) {
  useLanguage();
  const confirmAction = useOptionalConfirmDialog();
  const generatedId = useId();
  const navigationId = id || generatedId;
  const safeId = generatedId.replace(/[^a-z0-9]+/gi, '').toLowerCase();
  const fragmentDragMime = `${FRAGMENT_DRAG_PREFIX}${safeId}`;
  const categoryDragMime = `${CATEGORY_DRAG_PREFIX}${safeId}`;

  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [drives, setDrives] = useState<DriveState>(readDrives);
  const [fragmentBranches, setFragmentBranches] = useState<Record<string, boolean>>(() => readBranches(FRAGMENT_BRANCHES_KEY));
  const [categoryBranches, setCategoryBranches] = useState<Record<string, boolean>>(() => readBranches(CATEGORY_BRANCHES_KEY));

  // 片段重置状态
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');
  const [entryDragOver, setEntryDragOver] = useState<string | null>(null);

  // 组合编辑弹窗状态
  const [editingCombo, setEditingCombo] = useState<
    { mode: 'new'; parentId: string | null } | { mode: 'edit'; id: string; parentId: string | null } | null
  >(null);
  const [comboName, setComboName] = useState('');
  const [comboParentId, setComboParentId] = useState('');
  const [savingCombo, setSavingCombo] = useState(false);
  const [comboDialogError, setComboDialogError] = useState('');
  const [comboDragOver, setComboDragOver] = useState<string | null>(null);

  // 目录节点拖放（两盘使用独立 MIME，严禁跨盘拖入）
  const fragmentDragRef = useRef<string | null>(null);
  const categoryDragRef = useRef<string | null>(null);
  const [draggingFragmentId, setDraggingFragmentId] = useState<string | null>(null);
  const [fragmentDropTarget, setFragmentDropTarget] = useState<string | null | undefined>();
  const [draggingCategoryId, setDraggingCategoryId] = useState<string | null>(null);
  const [categoryDropTarget, setCategoryDropTarget] = useState<string | null | undefined>();

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!expanded) {
      setPickerOpen(false);
      return;
    }
    if (onRequestClose && isMobile) setPickerOpen(true);
  }, [expanded, onRequestClose, isMobile]);

  const prevExpandedRef = useRef(expanded);
  useLayoutEffect(() => {
    const changed = prevExpandedRef.current !== expanded;
    prevExpandedRef.current = expanded;
    if (!changed || isMobile) return;
    beginSidebarTransition(240);
  }, [expanded, isMobile]);

  const toggleDrive = (drive: 'items' | 'saved') => {
    setDrives(previous => {
      const next = { ...previous, [drive]: !previous[drive] };
      writeJson(DRIVES_PREFERENCE_KEY, next);
      return next;
    });
  };
  const ensureDriveOpen = (drive: 'items' | 'saved') => {
    setDrives(previous => {
      if (previous[drive]) return previous;
      const next = { ...previous, [drive]: true };
      writeJson(DRIVES_PREFERENCE_KEY, next);
      return next;
    });
  };

  // --- C 盘：片段数据 ---
  const fragmentNodeById = useMemo(() => new Map(directories.nodes.map(node => [node.id, node])), [directories.nodes]);
  const fragmentParents = useMemo(() => new Set(directories.nodes.map(node => node.parentId)), [directories.nodes]);
  const fragmentTree = useMemo(() => flattenDirectoryTree(directories.nodes), [directories.nodes]);
  const fragmentSelectedSet = useMemo(() => {
    if (scope !== 'items') return new Set<string>();
    if (allDirectoriesSelected) return new Set<string>(['*']);
    const result = new Set<string>(selectedDirectoryIds);
    if (fragmentUnclassified) result.add('');
    return result;
  }, [scope, allDirectoriesSelected, selectedDirectoryIds, fragmentUnclassified]);
  const selectedFragmentNode = useMemo(
    () => (scope === 'items' && !allDirectoriesSelected && !fragmentUnclassified && selectedDirectoryIds.length === 1
      ? fragmentNodeById.get(selectedDirectoryIds[0])
      : undefined),
    [scope, allDirectoriesSelected, fragmentUnclassified, selectedDirectoryIds, fragmentNodeById],
  );
  const fragmentAncestors = useMemo(() => {
    const values = new Set<string>();
    for (const value of fragmentSelectedSet) {
      for (let parent = fragmentNodeById.get(value)?.parentId; parent != null; parent = fragmentNodeById.get(parent)?.parentId) {
        if (values.has(parent)) break;
        values.add(parent);
      }
    }
    return values;
  }, [fragmentSelectedSet, fragmentNodeById]);
  useEffect(() => {
    setFragmentBranches(previous => {
      const changes = [...fragmentAncestors].filter(value => previous[value] !== true);
      if (!changes.length) return previous;
      return { ...previous, ...Object.fromEntries(changes.map(value => [value, true])) };
    });
  }, [fragmentAncestors]);

  const isFragmentOpen = (node: DirectoryTreeNode) => fragmentBranches[node.id] ?? (node.parentId == null || fragmentAncestors.has(node.id));
  const toggleFragmentBranch = (node: DirectoryTreeNode) => {
    setFragmentBranches(previous => {
      const next = { ...previous, [node.id]: !(previous[node.id] ?? (node.parentId == null || fragmentAncestors.has(node.id))) };
      writeJson(FRAGMENT_BRANCHES_KEY, next);
      return next;
    });
  };
  let fragmentHiddenBelow = Infinity;
  const visibleFragments = fragmentTree.filter(node => {
    if (node.depth > fragmentHiddenBelow) return false;
    fragmentHiddenBelow = isFragmentOpen(node) ? Infinity : node.depth;
    return true;
  });

  const fragmentCounts = useMemo(() => {
    const values = new Map<string, Set<string>>([
      ['*', new Set()],
      ['', new Set()],
      ...directories.nodes.map(node => [node.id, new Set<string>()] as [string, Set<string>]),
    ]);
    for (const entry of fragmentEntries) {
      const section = librarySectionOf(entry);
      if (!section) continue;
      values.get('*')!.add(entry.id);
      if (section === 'originals') { values.get('')!.add(entry.id); continue; }
      if (!isPromptLibraryFragmentEntry(entry)) continue;
      const directoryIds = getPromptLibraryEntryDirectoryIds(entry, directories);
      if (!directoryIds.length) values.get('')!.add(entry.id);
      for (const directoryId of directoryIds) {
        for (const node of getPromptLibraryDirectoryPath(directories, directoryId)) {
          values.get(node.id)?.add(entry.id);
        }
      }
    }
    return new Map<string, number | string>([...values].map(([key, ids]) => [key, countsPending && !ids.size ? '—' : ids.size]));
  }, [fragmentEntries, directories, countsPending]);

  const describeFragmentTooltip = (nodeId: string) => {
    const node = fragmentNodeById.get(nodeId);
    if (!node) return undefined;
    const rawEffective = getPromptLibraryDirectoryPurpose(directories, nodeId);
    const normalizedEffective = rawEffective ? normalizePromptPurposeId(rawEffective) : '';
    const effectivePurpose = (PROMPT_PURPOSE_IDS as readonly string[]).includes(normalizedEffective) ? normalizedEffective : undefined;
    const explicitNormalized = node.purpose && node.purpose !== 'none' ? normalizePromptPurposeId(node.purpose) : '';
    const explicitPurpose = Boolean(explicitNormalized && (PROMPT_PURPOSE_IDS as readonly string[]).includes(explicitNormalized));
    const isPresetDirect = !node.purpose && Boolean(PROMPT_LIBRARY_PURPOSE_FROM_DIRECTORY[node.id as keyof typeof PROMPT_LIBRARY_PURPOSE_FROM_DIRECTORY]);
    const isInherited = !explicitPurpose && !isPresetDirect && Boolean(effectivePurpose);
    const pathLabel = getPromptLibraryDirectoryPath(directories, nodeId).map(item => item.name).join(' / ');
    const purposeText = effectivePurpose ? t(promptPurposeLabel(effectivePurpose)) : '';
    return purposeText
      ? `${pathLabel} · ${t(isInherited ? '继承用途' : '默认用途')}：${purposeText}`
      : `${pathLabel} · ${t('未绑定用途（仅作文件夹）')}`;
  };

  // --- D 盘：组合数据 ---
  const comboEntries = useMemo(() => [...new Map(combinationChains.map(chain => [chain.id, chain])).values()], [combinationChains]);
  const validCombinationIds = useMemo(
    () => new Set(comboEntries.filter(chain => !isPromptLibraryCharacterProjection(chain)).map(chain => chain.id)),
    [comboEntries],
  );
  const customCharacters = useMemo(() => suppliedCharacters ?? listPromptLibraryCustomCharacters(combinationChains), [suppliedCharacters, combinationChains]);
  const categoryTree = useMemo(
    () => projectPromptLibraryCategoryTree(
      comboEntries,
      getCustomChainTags([...categoryNames, ...(selectedCategory ? [selectedCategory] : [])]),
      suppliedCategoryTree || emptyPromptLibraryCategoryTree(),
      customCharacters,
    ),
    [comboEntries, categoryNames, selectedCategory, suppliedCategoryTree, customCharacters],
  );
  const categoryNodeById = useMemo(() => new Map(categoryTree.nodes.map(node => [node.id, node])), [categoryTree.nodes]);
  const categoryParents = useMemo(() => new Set(categoryTree.nodes.map(node => node.parentId)), [categoryTree.nodes]);
  const categoryFlat = useMemo(() => flattenDirectoryTree(categoryTree.nodes), [categoryTree.nodes]);
  const categoryCounts = useMemo(() => {
    const values = new Map<string, number | string>(
      promptLibraryCategoryCounts(comboEntries, categoryNames, categoryTree).map(([name, count]) => [name, count] as const),
    );
    if (countsPending) for (const [key, count] of values) if (count === 0) values.set(key, '—');
    return values;
  }, [comboEntries, categoryNames, categoryTree, countsPending]);
  const comboFolderIds = useMemo(() => new Set(categoryTree.nodes.map(node => node.id)), [categoryTree.nodes]);
  const comboUncategorized = useMemo(
    () => comboEntries.filter(chain => !getCustomChainTags(chain.tags).some(tag => comboFolderIds.has(tag))).length,
    [comboEntries, comboFolderIds],
  );
  const comboTotalCount = countsPending && !comboEntries.length ? '—' : comboEntries.length;
  const comboUnclassifiedCount = countsPending && !comboUncategorized ? '—' : comboUncategorized;
  const selectedComboKey = scope === 'saved' ? (selectedCategory !== null ? selectedCategory : categoryUnclassified ? '' : '*') : null;
  const canEditSelectedCombo = scope === 'saved' && selectedCategory !== null && comboFolderIds.has(selectedCategory) && !isProtectedCategory(selectedCategory);

  const categoryAncestors = useMemo(() => {
    const values = new Set<string>();
    if (selectedComboKey && selectedComboKey !== '*' && selectedComboKey !== '') {
      for (let parent = categoryNodeById.get(selectedComboKey)?.parentId; parent != null; parent = categoryNodeById.get(parent)?.parentId) {
        if (values.has(parent)) break;
        values.add(parent);
      }
    }
    return values;
  }, [selectedComboKey, categoryNodeById]);
  useEffect(() => {
    setCategoryBranches(previous => {
      const changes = [...categoryAncestors].filter(value => previous[value] !== true);
      if (!changes.length) return previous;
      return { ...previous, ...Object.fromEntries(changes.map(value => [value, true])) };
    });
  }, [categoryAncestors]);

  const isCategoryOpen = (node: DirectoryTreeNode) => categoryBranches[node.id] ?? (node.parentId == null || categoryAncestors.has(node.id));
  const toggleCategoryBranch = (node: DirectoryTreeNode) => {
    setCategoryBranches(previous => {
      const next = { ...previous, [node.id]: !(previous[node.id] ?? (node.parentId == null || categoryAncestors.has(node.id))) };
      writeJson(CATEGORY_BRANCHES_KEY, next);
      return next;
    });
  };
  let categoryHiddenBelow = Infinity;
  const visibleCategories = categoryFlat.filter(node => {
    if (node.depth > categoryHiddenBelow) return false;
    categoryHiddenBelow = isCategoryOpen(node) ? Infinity : node.depth;
    return true;
  });

  // --- 操作可用性 ---
  const fragmentBusy = directoriesDisabled || resetting;
  const comboBusy = categoriesDisabled || savingCombo;
  const fragmentMoveAvailable = Boolean(onMoveDirectory) && !fragmentBusy;
  const comboMoveAvailable = Boolean(onUpdateCategory) && !comboBusy;
  const canResetFragments = Boolean(onResetDirectories || onCreateDirectory || onRenameDirectory || onDeleteDirectory);

  const clearFragmentDrag = () => { fragmentDragRef.current = null; setDraggingFragmentId(null); setFragmentDropTarget(undefined); };
  const clearCategoryDrag = () => { categoryDragRef.current = null; setDraggingCategoryId(null); setCategoryDropTarget(undefined); };

  useEffect(() => {
    if (!fragmentMoveAvailable || !expanded || (fragmentDragRef.current && !fragmentNodeById.has(fragmentDragRef.current))) {
      fragmentDragRef.current = null; setDraggingFragmentId(null); setFragmentDropTarget(undefined);
    }
  }, [fragmentMoveAvailable, expanded, fragmentNodeById]);
  useEffect(() => {
    if (!comboMoveAvailable || !expanded || (categoryDragRef.current && !categoryNodeById.has(categoryDragRef.current))) {
      categoryDragRef.current = null; setDraggingCategoryId(null); setCategoryDropTarget(undefined);
    }
  }, [comboMoveAvailable, expanded, categoryNodeById]);

  // --- 片段目录拖放与重置 ---
  const hasFragmentNodePayload = (event: React.DragEvent) => Array.from(event.dataTransfer?.types || []).includes(fragmentDragMime);
  const canMoveFragment = (parentId: string | null) => {
    const source = fragmentDragRef.current ? fragmentNodeById.get(fragmentDragRef.current) : undefined;
    if (!fragmentMoveAvailable || !source || (parentId !== null && !fragmentNodeById.has(parentId)) || (source.parentId ?? null) === parentId) return false;
    for (let parent = parentId; parent !== null; parent = fragmentNodeById.get(parent)?.parentId ?? null) if (parent === source.id) return false;
    return true;
  };
  const hoverFragmentDir = (event: React.DragEvent, parentId: string | null | undefined) => {
    if (!hasFragmentNodePayload(event)) return;
    event.preventDefault(); event.stopPropagation();
    const valid = parentId !== undefined && canMoveFragment(parentId);
    event.dataTransfer.dropEffect = valid ? 'move' : 'none';
    setFragmentDropTarget(valid ? parentId : undefined);
  };
  const dropFragmentDir = (event: React.DragEvent, parentId: string | null | undefined) => {
    if (!hasFragmentNodePayload(event)) return;
    event.preventDefault(); event.stopPropagation();
    const sourceId = fragmentDragRef.current;
    const valid = parentId !== undefined && canMoveFragment(parentId) && event.dataTransfer.getData(fragmentDragMime) === sourceId;
    clearFragmentDrag();
    if (valid && sourceId && parentId !== undefined) {
      if (parentId !== null) {
        setFragmentBranches(previous => {
          const next = { ...previous, [parentId]: true };
          writeJson(FRAGMENT_BRANCHES_KEY, next);
          return next;
        });
      }
      onMoveDirectory?.(sourceId, parentId);
    }
  };
  const dropFragmentEntries = (event: React.DragEvent, targetId: string) => {
    if (!event.dataTransfer.types.includes(PROMPT_LIBRARY_ENTRY_DRAG_TYPE)) return;
    event.preventDefault();
    setEntryDragOver(null);
    if (directoriesDisabled || !fragmentNodeById.has(targetId) || !onDropEntries) return;
    try {
      const parsed: unknown = JSON.parse(event.dataTransfer.getData(PROMPT_LIBRARY_ENTRY_DRAG_TYPE));
      if (Array.isArray(parsed)) {
        const validIds = parsed.filter((item): item is string => typeof item === 'string' && Boolean(item));
        if (validIds.length) void onDropEntries(validIds, targetId);
      }
    } catch { /* 忽略非提示词条目拖拽载荷 */ }
  };
  const handleResetFragments = async () => {
    if (fragmentBusy) return;
    if (onResetDirectories) { onResetDirectories(); return; }
    const message = t('将恢复为默认的 6 个文件夹（人物 / 服饰 / 动作 / 场景 / 镜头 / 常用）；其他文件夹中的片段移至「未归类」并保留用途，提示词内容不受影响。');
    const confirmed = confirmAction
      ? await confirmAction({
          title: t('恢复默认文件夹？'),
          message,
          confirmLabel: t('恢复默认'),
          cancelLabel: t('取消'),
          tone: 'danger',
        })
      : (typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(`${t('恢复默认文件夹？')}\n${message}`) : false);
    if (!confirmed) return;
    setResetting(true);
    setResetError('');
    try {
      await resetPromptLibraryDirectories(directories.revision);
      onSelectDirectory({ directoryIds: [], allDirectories: true, unclassified: false });
    } catch (error) {
      setResetError(error instanceof Error ? error.message : t('恢复默认文件夹失败'));
    } finally {
      setResetting(false);
    }
  };

  // --- 组合目录拖放与编辑 ---
  const hasCategoryNodePayload = (event: React.DragEvent) => Array.from(event.dataTransfer?.types || []).includes(categoryDragMime);
  const canMoveCategory = (parentId: string | null) => {
    const source = categoryDragRef.current ? categoryNodeById.get(categoryDragRef.current) : undefined;
    if (!comboMoveAvailable || !source || isProtectedCategory(source.id) || (parentId !== null && !categoryNodeById.has(parentId)) || (source.parentId ?? null) === parentId) return false;
    for (let parent = parentId; parent !== null; parent = categoryNodeById.get(parent)?.parentId ?? null) if (parent === source.id) return false;
    return true;
  };
  const hoverCategoryDir = (event: React.DragEvent, parentId: string | null | undefined) => {
    if (!hasCategoryNodePayload(event)) return;
    event.preventDefault(); event.stopPropagation();
    const valid = parentId !== undefined && canMoveCategory(parentId);
    event.dataTransfer.dropEffect = valid ? 'move' : 'none';
    setCategoryDropTarget(valid ? parentId : undefined);
  };
  const moveComboFolder = async (rawId: string, targetParentId: string | null) => {
    if (comboBusy || !onUpdateCategory || isProtectedCategory(rawId)) return;
    setSavingCombo(true);
    try {
      await onUpdateCategory(rawId, { parentId: targetParentId });
    } catch (cause) {
      notify?.(cause instanceof Error ? cause.message : t('保存文件夹失败'), 'error');
    } finally {
      setSavingCombo(false);
    }
  };
  const dropCategoryDir = (event: React.DragEvent, parentId: string | null | undefined) => {
    if (!hasCategoryNodePayload(event)) return;
    event.preventDefault(); event.stopPropagation();
    const sourceId = categoryDragRef.current;
    const valid = parentId !== undefined && canMoveCategory(parentId) && event.dataTransfer.getData(categoryDragMime) === sourceId;
    clearCategoryDrag();
    if (valid && sourceId && parentId !== undefined) {
      if (parentId !== null) {
        setCategoryBranches(previous => {
          const next = { ...previous, [parentId]: true };
          writeJson(CATEGORY_BRANCHES_KEY, next);
          return next;
        });
      }
      void moveComboFolder(sourceId, parentId);
    }
  };
  const dropCombinations = (event: React.DragEvent, targetId: string) => {
    if (!event.dataTransfer.types.includes(PROMPT_LIBRARY_COMBINATION_DRAG_TYPE)) return;
    event.preventDefault();
    setComboDragOver(null);
    if (comboBusy || !comboFolderIds.has(targetId) || !onMoveCombinationsToCategory) return;
    try {
      const parsed: unknown = JSON.parse(event.dataTransfer.getData(PROMPT_LIBRARY_COMBINATION_DRAG_TYPE));
      if (Array.isArray(parsed)) {
        const validIds = parsed.filter((item): item is string => typeof item === 'string' && validCombinationIds.has(item));
        if (validIds.length) {
          void Promise.resolve(onMoveCombinationsToCategory(validIds, targetId)).catch(cause => {
            notify?.(cause instanceof Error ? cause.message : t('保存文件夹失败'), 'error');
          });
        }
      }
    } catch { /* 忽略非组合条目拖拽载荷 */ }
  };

  const openNewCombo = (rawParentId: string | null) => {
    if (comboBusy || !onCreateCategory) return;
    const safeParent = rawParentId && !isProtectedCategory(rawParentId) ? rawParentId : '';
    setEditingCombo({ mode: 'new', parentId: safeParent || null });
    setComboName('');
    setComboParentId(safeParent);
    setComboDialogError('');
  };
  const openEditCombo = (rawId: string) => {
    if (comboBusy || !onUpdateCategory || isProtectedCategory(rawId)) return;
    const node = categoryNodeById.get(rawId);
    if (!node) return;
    setEditingCombo({ mode: 'edit', id: node.id, parentId: node.parentId });
    setComboName(node.name);
    setComboParentId(node.parentId || '');
    setComboDialogError('');
  };
  const submitComboDialog = async () => {
    const trimmed = comboName.trim();
    if (!editingCombo || !trimmed || comboBusy) return;
    setSavingCombo(true);
    setComboDialogError('');
    try {
      const nextParent = comboParentId.trim() || null;
      if (editingCombo.mode === 'new') {
        if (!onCreateCategory) return;
        await onCreateCategory(trimmed, nextParent);
        setEditingCombo(null);
        onSelectCategory({ category: trimmed, unclassified: false });
      } else {
        if (!onUpdateCategory) return;
        const patch: { name?: string; parentId?: string | null } = {};
        if (trimmed !== editingCombo.id) patch.name = trimmed;
        if (nextParent !== editingCombo.parentId) patch.parentId = nextParent;
        if (Object.keys(patch).length > 0) await onUpdateCategory(editingCombo.id, patch);
        setEditingCombo(null);
        if (selectedCategory === editingCombo.id && trimmed !== editingCombo.id) {
          onSelectCategory({ category: trimmed, unclassified: false });
        }
      }
    } catch (cause) {
      setComboDialogError(cause instanceof Error ? cause.message : t('保存文件夹失败'));
    } finally {
      setSavingCombo(false);
    }
  };
  const removeComboFolder = async (rawId: string) => {
    if (comboBusy || !onDeleteCategory || isProtectedCategory(rawId)) return;
    const node = categoryNodeById.get(rawId);
    if (!node) return;
    const message = t('仅删除文件夹，里面的组合与子文件夹都会保留。');
    const title = t('删除文件夹「{0}」？', [node.name]);
    const confirmed = confirmAction
      ? await confirmAction({ title, message, confirmLabel: t('删除文件夹'), cancelLabel: t('取消'), tone: 'danger' })
      : (typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(`${title}\n${message}`) : false);
    if (!confirmed) return;
    setSavingCombo(true);
    try {
      await onDeleteCategory(rawId);
      if (selectedCategory === rawId) onSelectCategory({ category: null, unclassified: false });
    } catch (cause) {
      notify?.(cause instanceof Error ? cause.message : t('删除文件夹失败'), 'error');
    } finally {
      setSavingCombo(false);
    }
  };

  // --- 计数 id 与手机端值 ---
  const countIds = useMemo(() => {
    const map = new Map<string, string>();
    map.set('items:*', `${navigationId}-f-all`);
    map.set('items:', `${navigationId}-f-unclassified`);
    directories.nodes.forEach((node, idx) => map.set(`items:${node.id}`, `${navigationId}-f-${idx}`));
    map.set('saved:*', `${navigationId}-c-all`);
    map.set('saved:', `${navigationId}-c-unclassified`);
    categoryTree.nodes.forEach((node, idx) => map.set(`saved:${node.id}`, `${navigationId}-c-${idx}`));
    return map;
  }, [navigationId, directories.nodes, categoryTree.nodes]);

  const activeMobileValue = useMemo(() => {
    if (scope === 'saved') {
      return selectedCategory !== null ? `saved:category:${selectedCategory}` : categoryUnclassified ? 'saved:' : 'saved:*';
    }
    if (allDirectoriesSelected) return 'items:*';
    if (fragmentUnclassified && !selectedDirectoryIds.length) return 'items:';
    if (selectedDirectoryIds.length === 1 && !fragmentUnclassified) return `items:${selectedDirectoryIds[0]}`;
    return 'items:#selected';
  }, [scope, selectedCategory, categoryUnclassified, allDirectoriesSelected, fragmentUnclassified, selectedDirectoryIds]);

  const mobileTriggerLabel = useMemo(() => {
    if (scope === 'saved') {
      if (selectedCategory !== null) {
        const match = categoryFlat.find(node => node.id === selectedCategory);
        const count = categoryCounts.get(selectedCategory);
        const name = match ? match.path.join(' / ') : selectedCategory;
        return count === undefined ? `${t('组合')} / ${name}` : `${t('组合')} / ${name} (${count})`;
      }
      const label = categoryUnclassified ? t('未归类') : t('全部');
      const count = categoryUnclassified ? comboUnclassifiedCount : comboTotalCount;
      return `${t('组合')} / ${label} (${count})`;
    }
    if (allDirectoriesSelected) return `${t('片段')} / ${t('全部')} (${fragmentCounts.get('*') ?? 0})`;
    if (fragmentUnclassified && !selectedDirectoryIds.length) return `${t('片段')} / ${t('未归类')} (${fragmentCounts.get('') ?? 0})`;
    if (selectedDirectoryIds.length === 1 && !fragmentUnclassified) {
      const match = fragmentTree.find(node => node.id === selectedDirectoryIds[0]);
      const count = fragmentCounts.get(selectedDirectoryIds[0]);
      const name = match ? match.path.join(' / ') : selectedDirectoryIds[0];
      return count === undefined ? `${t('片段')} / ${name}` : `${t('片段')} / ${name} (${count})`;
    }
    return t('已选 {0} 个文件夹', [selectedDirectoryIds.length + Number(fragmentUnclassified)]);
  }, [scope, selectedCategory, categoryUnclassified, categoryFlat, categoryCounts, comboTotalCount, comboUnclassifiedCount, allDirectoriesSelected, fragmentUnclassified, selectedDirectoryIds, fragmentTree, fragmentCounts]);

  const closePicker = () => {
    setPickerOpen(false);
    if (onRequestClose && isMobile) onRequestClose();
  };
  const openManagementFromSheet = (action: () => void) => {
    setPickerOpen(false);
    action();
  };

  // --- 表头管理按钮（片段与组合各自独立） ---
  const renderFragmentActions = (inSheet = false) => {
    const wrap = (fn: () => void) => (inSheet ? openManagementFromSheet(fn) : fn());
    return (
      <>
        {onCreateDirectory && (
          <ToolbarButton
            aria-label={t('新建文件夹')}
            title={t('新建文件夹')}
            disabled={fragmentBusy}
            onClick={() => wrap(() => onCreateDirectory(selectedFragmentNode?.id ?? null))}
            className="!h-8 !px-2"
          >
            <Plus className="h-3.5 w-3.5" />
          </ToolbarButton>
        )}
        {selectedFragmentNode ? (
          <>
            {onRenameDirectory && (
              <ToolbarButton
                aria-label={t('编辑文件夹')}
                title={t('编辑文件夹')}
                disabled={fragmentBusy}
                onClick={() => wrap(() => onRenameDirectory(selectedFragmentNode.id))}
                className="!h-8 !px-2"
              >
                <Pencil className="h-3.5 w-3.5" />
              </ToolbarButton>
            )}
            {onDeleteDirectory && (
              <ToolbarButton
                aria-label={t('删除文件夹')}
                title={t('删除文件夹')}
                disabled={fragmentBusy}
                onClick={() => wrap(() => onDeleteDirectory(selectedFragmentNode.id))}
                className="!h-8 !px-2"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </ToolbarButton>
            )}
          </>
        ) : (
          canResetFragments && (
            <ToolbarButton
              aria-label={t('恢复默认文件夹')}
              title={t('恢复默认文件夹')}
              disabled={fragmentBusy}
              onClick={() => wrap(() => { void handleResetFragments(); })}
              className="!h-8 !px-2"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </ToolbarButton>
          )
        )}
      </>
    );
  };

  const renderCategoryActions = (inSheet = false) => {
    const wrap = (fn: () => void) => (inSheet ? openManagementFromSheet(fn) : fn());
    return (
      <>
        {onCreateCategory && (
          <ToolbarButton
            aria-label={t('新建文件夹')}
            title={t('新建文件夹')}
            disabled={comboBusy}
            onClick={() => wrap(() => openNewCombo(canEditSelectedCombo ? selectedCategory : null))}
            className="!h-8 !px-2"
          >
            <Plus className="h-3.5 w-3.5" />
          </ToolbarButton>
        )}
        {canEditSelectedCombo && selectedCategory && (
          <>
            {onUpdateCategory && (
              <ToolbarButton
                aria-label={t('编辑文件夹')}
                title={t('编辑文件夹')}
                disabled={comboBusy}
                onClick={() => wrap(() => openEditCombo(selectedCategory))}
                className="!h-8 !px-2"
              >
                <Pencil className="h-3.5 w-3.5" />
              </ToolbarButton>
            )}
            {onDeleteCategory && (
              <ToolbarButton
                aria-label={t('删除文件夹')}
                title={t('删除文件夹')}
                disabled={comboBusy}
                onClick={() => wrap(() => { void removeComboFolder(selectedCategory); })}
                className="!h-8 !px-2"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </ToolbarButton>
            )}
          </>
        )}
      </>
    );
  };

  const sheetHeaderActions = scope === 'items'
    ? (onCreateDirectory || (selectedFragmentNode && (onRenameDirectory || onDeleteDirectory)) || (!selectedFragmentNode && canResetFragments)
      ? renderFragmentActions(true)
      : undefined)
    : (onCreateCategory || (canEditSelectedCombo && (onUpdateCategory || onDeleteCategory))
      ? renderCategoryActions(true)
      : undefined);

  const countSpan = (key: string, value: number | string | undefined) =>
    value === undefined ? null : <span id={countIds.get(key)} className="shrink-0 text-xs tabular-nums opacity-60">{value}</span>;

  const pickerSheet = (
    <ImagePreviewPortal>
      <MobileBottomSheet open={pickerOpen} title={t('选择文件夹')} onClose={closePicker} headerActions={sheetHeaderActions}>
        <div role="listbox" aria-label={t('选择文件夹')} data-directory-selected={activeMobileValue} className="space-y-3">
          <div className="space-y-1">
            <div className="px-3 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('片段')}</div>
            {[
              { value: 'items:*', label: t('全部'), count: fragmentCounts.get('*'), action: () => onSelectDirectory({ directoryIds: [], allDirectories: true, unclassified: false }) },
              { value: 'items:', label: t('未归类'), count: fragmentCounts.get(''), action: () => onSelectDirectory({ directoryIds: [], allDirectories: false, unclassified: true }) },
              ...fragmentTree.map(node => ({
                value: `items:${node.id}`,
                label: node.path.join(' / '),
                count: fragmentCounts.get(node.id),
                action: () => onSelectDirectory({ directoryIds: [node.id], allDirectories: false, unclassified: false }),
              })),
            ].map(option => {
              const active = option.value === activeMobileValue;
              const text = option.count === undefined ? option.label : `${option.label} (${option.count})`;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  data-value={option.value}
                  aria-label={`${t('片段')} / ${text}`}
                  aria-selected={active}
                  disabled={fragmentBusy}
                  onClick={() => { option.action(); closePicker(); }}
                  className={`mobile-touch flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${active ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'} ${fragmentBusy ? 'opacity-60' : ''}`}
                >
                  <Folder className="h-4 w-4 flex-none" />
                  <span className="min-w-0 flex-1 truncate">{text}</span>
                </button>
              );
            })}
          </div>
          <div className="border-t border-gray-200/80 dark:border-gray-800" />
          <div className="space-y-1">
            <div className="px-3 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('组合')}</div>
            {[
              { value: 'saved:*', label: t('全部'), count: comboTotalCount, action: () => onSelectCategory({ category: null, unclassified: false }) },
              { value: 'saved:', label: t('未归类'), count: comboUnclassifiedCount, action: () => onSelectCategory({ category: null, unclassified: true }) },
              ...categoryFlat.map(node => ({
                value: `saved:category:${node.id}`,
                label: node.path.join(' / '),
                count: categoryCounts.get(node.id),
                action: () => onSelectCategory({ category: node.id, unclassified: false }),
              })),
            ].map(option => {
              const active = option.value === activeMobileValue;
              const text = option.count === undefined ? option.label : `${option.label} (${option.count})`;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  data-value={option.value}
                  aria-label={`${t('组合')} / ${text}`}
                  aria-selected={active}
                  disabled={comboBusy}
                  onClick={() => { option.action(); closePicker(); }}
                  className={`mobile-touch flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${active ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'} ${comboBusy ? 'opacity-60' : ''}`}
                >
                  <Folder className="h-4 w-4 flex-none" />
                  <span className="min-w-0 flex-1 truncate">{text}</span>
                </button>
              );
            })}
          </div>
        </div>
      </MobileBottomSheet>
    </ImagePreviewPortal>
  );

  const renderFragmentRow = (value: string, label: string, ariaLabel: string, path: string, depth: number, node?: DirectoryTreeNode) => {
    const active = fragmentSelectedSet.has(value);
    const hasChildren = Boolean(node && fragmentParents.has(value));
    const countKey = `items:${value}`;
    const countVal = fragmentCounts.get(value);
    const tooltip = node ? describeFragmentTooltip(node.id) : path;
    const isDropTarget = Boolean(node && fragmentDropTarget === value);
    const isEntryHover = Boolean(node && entryDragOver === value);
    return (
      <div
        key={`f:${value}`}
        onDragOverCapture={event => hoverFragmentDir(event, node?.id)}
        onDropCapture={event => dropFragmentDir(event, node?.id)}
        onDragLeave={event => {
          if (hasFragmentNodePayload(event) && !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
            setFragmentDropTarget(undefined);
          }
        }}
        className={`directory-tree-row group mobile-touch flex min-w-0 items-center gap-2 rounded-lg text-left text-sm ${active ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'} ${isDropTarget ? 'ring-2 ring-indigo-500' : ''} ${fragmentBusy ? 'opacity-50' : ''}`}
        style={{ paddingLeft: 8 + Math.min(depth, 6) * 14 }}
      >
        {hasChildren && node ? (
          <button
            type="button"
            disabled={fragmentBusy}
            aria-label={t(isFragmentOpen(node) ? '收起目录「{0}」' : '展开目录「{0}」', [path])}
            aria-expanded={isFragmentOpen(node)}
            onClick={event => { event.stopPropagation(); toggleFragmentBranch(node); }}
            className="flex h-11 w-4 flex-none items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            {isFragmentOpen(node) ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ) : <span aria-hidden="true" className="w-4 flex-none" />}
        <button
          type="button"
          disabled={fragmentBusy}
          draggable={Boolean(node && fragmentMoveAvailable)}
          onDragStart={event => {
            if (!node || !onMoveDirectory) return;
            if (!fragmentMoveAvailable) { event.preventDefault(); return; }
            event.stopPropagation();
            event.dataTransfer.setData(fragmentDragMime, node.id);
            event.dataTransfer.effectAllowed = 'move';
            fragmentDragRef.current = node.id;
            setDraggingFragmentId(node.id);
            setFragmentDropTarget(undefined);
          }}
          onDragEnd={event => {
            if (fragmentDragRef.current) { event.stopPropagation(); clearFragmentDrag(); }
          }}
          onDragOver={node && onDropEntries ? event => {
            if (!directoriesDisabled && fragmentNodeById.has(node.id) && event.dataTransfer.types.includes(PROMPT_LIBRARY_ENTRY_DRAG_TYPE)) {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'link';
              setEntryDragOver(node.id);
            }
          } : undefined}
          onDragLeave={node && onDropEntries ? () => setEntryDragOver(current => (current === node.id ? null : current)) : undefined}
          onDrop={node && onDropEntries ? event => dropFragmentEntries(event, node.id) : undefined}
          aria-label={ariaLabel}
          title={tooltip}
          aria-current={active ? 'page' : undefined}
          aria-describedby={countVal !== undefined ? countIds.get(countKey) : undefined}
          onClick={() => {
            if (fragmentBusy) return;
            onSelectDirectory({ directoryIds: value && value !== '*' ? [value] : [], allDirectories: value === '*', unclassified: value === '' });
          }}
          className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg py-2 pr-2 text-left focus-visible:outline-2 focus-visible:outline-indigo-500 ${isEntryHover ? 'ring-2 ring-indigo-500' : ''}`}
        >
          <Folder className="h-4 w-4 flex-none" />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {countSpan(countKey, countVal)}
        </button>
      </div>
    );
  };

  const renderCategoryRow = (value: string, label: string, ariaLabel: string, path: string, depth: number, node?: DirectoryTreeNode) => {
    const active = selectedComboKey === value;
    const hasChildren = Boolean(node && categoryParents.has(value));
    const protectedNode = Boolean(node && isProtectedCategory(node.id));
    const countKey = `saved:${value}`;
    const countVal = value === '*' ? comboTotalCount : value === '' ? comboUnclassifiedCount : categoryCounts.get(value);
    const isDropTarget = Boolean(node && categoryDropTarget === value);
    const isComboHover = Boolean(node && comboDragOver === value);
    return (
      <div
        key={`c:${value}`}
        onDragOverCapture={event => hoverCategoryDir(event, node?.id)}
        onDropCapture={event => dropCategoryDir(event, node?.id)}
        onDragLeave={event => {
          if (hasCategoryNodePayload(event) && !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
            setCategoryDropTarget(undefined);
          }
        }}
        className={`directory-tree-row group mobile-touch flex min-w-0 items-center gap-2 rounded-lg text-left text-sm ${active ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'} ${isDropTarget ? 'ring-2 ring-indigo-500' : ''} ${comboBusy ? 'opacity-50' : ''}`}
        style={{ paddingLeft: 8 + Math.min(depth, 6) * 14 }}
      >
        {hasChildren && node ? (
          <button
            type="button"
            disabled={comboBusy}
            aria-label={t(isCategoryOpen(node) ? '收起目录「{0}」' : '展开目录「{0}」', [path])}
            aria-expanded={isCategoryOpen(node)}
            onClick={event => { event.stopPropagation(); toggleCategoryBranch(node); }}
            className="flex h-11 w-4 flex-none items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            {isCategoryOpen(node) ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ) : <span aria-hidden="true" className="w-4 flex-none" />}
        <button
          type="button"
          disabled={comboBusy}
          draggable={node ? (protectedNode ? false : Boolean(comboMoveAvailable)) : undefined}
          onDragStart={event => {
            if (!node || !onUpdateCategory) return;
            if (!comboMoveAvailable || protectedNode) { event.preventDefault(); return; }
            event.stopPropagation();
            event.dataTransfer.setData(categoryDragMime, node.id);
            event.dataTransfer.effectAllowed = 'move';
            categoryDragRef.current = node.id;
            setDraggingCategoryId(node.id);
            setCategoryDropTarget(undefined);
          }}
          onDragEnd={event => {
            if (categoryDragRef.current) { event.stopPropagation(); clearCategoryDrag(); }
          }}
          onDragOver={node && onMoveCombinationsToCategory ? event => {
            if (!comboBusy && comboFolderIds.has(node.id) && event.dataTransfer.types.includes(PROMPT_LIBRARY_COMBINATION_DRAG_TYPE)) {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'link';
              setComboDragOver(node.id);
            }
          } : undefined}
          onDragLeave={node && onMoveCombinationsToCategory ? () => setComboDragOver(current => (current === node.id ? null : current)) : undefined}
          onDrop={node && onMoveCombinationsToCategory ? event => dropCombinations(event, node.id) : undefined}
          aria-label={ariaLabel}
          title={path}
          aria-current={active ? 'page' : undefined}
          aria-describedby={countVal !== undefined ? countIds.get(countKey) : undefined}
          onClick={() => {
            if (comboBusy) return;
            onSelectCategory({ category: value && value !== '*' ? value : null, unclassified: value === '' });
          }}
          className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg py-2 pr-2 text-left focus-visible:outline-2 focus-visible:outline-indigo-500 ${isComboHover ? 'ring-2 ring-indigo-500' : ''}`}
        >
          <Folder className="h-4 w-4 flex-none" />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {countSpan(countKey, countVal)}
        </button>
      </div>
    );
  };

  const dialogNode = editingCombo && (
    <DirectoryNodeDialog
      title={editingCombo.mode === 'new' ? '新建文件夹' : '编辑文件夹'}
      nodes={categoryTree.nodes}
      name={comboName}
      parentId={comboParentId}
      editingId={editingCombo.mode === 'edit' ? editingCombo.id : undefined}
      nameLabel={t('文件夹名称')}
      parentLabel={t('上级文件夹')}
      maxLength={60}
      busy={savingCombo}
      disabled={categoriesDisabled}
      error={comboDialogError}
      onNameChange={setComboName}
      onParentChange={setComboParentId}
      onSubmit={submitComboDialog}
      onClose={() => { if (!savingCombo) setEditingCombo(null); }}
    />
  );

  if (isMobile && !expanded) {
    return (
      <>
        <aside id={navigationId} hidden aria-label={t('提示词文件夹导航')} className="hidden" data-directory-selected={activeMobileValue} />
        {dialogNode}
      </>
    );
  }
  if (onRequestClose && isMobile) {
    return (
      <>
        <aside id={navigationId} hidden aria-label={t('提示词文件夹导航')} className="hidden" data-directory-selected={activeMobileValue} />
        {pickerSheet}
        {dialogNode}
      </>
    );
  }

  return (
    <>
      <aside
        id={navigationId}
        aria-label={t('提示词文件夹导航')}
        aria-hidden={!expanded || undefined}
        inert={!expanded || undefined}
        data-expanded={expanded ? 'true' : 'false'}
        data-directory-selected={activeMobileValue}
        onTransitionEnd={event => {
          if (event.target === event.currentTarget && event.propertyName === 'width') endSidebarTransition();
        }}
        className={`directory-tree-navigation workspace-category-navigation workspace-category-drawer appearance-panel workspace-fixed-pane flex min-h-0 flex-none flex-col overflow-hidden border-b border-gray-200 dark:border-gray-800 md:w-52 ${expanded ? '' : 'max-md:hidden'} md:border-b-0 md:border-r prompt-library-directory-navigation`}
      >
        <div className="workspace-category-drawer__inner flex h-full min-h-0 flex-col p-3 w-52">
          <button
            type="button"
            data-appearance="control"
            data-tone="neutral"
            data-value={activeMobileValue}
            aria-label={t('选择文件夹')}
            title={t('选择文件夹')}
            aria-haspopup="dialog"
            aria-expanded={pickerOpen}
            disabled={fragmentBusy && comboBusy}
            onClick={() => setPickerOpen(true)}
            className="mobile-touch flex min-h-11 w-full min-w-0 shrink-0 items-center gap-2 rounded-lg border border-gray-300 bg-transparent px-2 py-2 text-left text-sm text-gray-700 dark:border-gray-700 dark:text-gray-200 md:hidden"
          >
            <span className="min-w-0 flex-1 truncate">{mobileTriggerLabel}</span>
            <ChevronDown className="h-4 w-4 flex-none opacity-60" aria-hidden="true" />
          </button>
          {pickerSheet}
          <nav className="directory-tree-scroll-viewport hidden min-h-0 space-y-1 md:block md:flex-1 md:overflow-y-auto">
            <section aria-label={t('片段')} className="space-y-1">
              {resetError && (
                <div role="alert" className="mb-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                  {resetError}
                </div>
              )}
              <div className="mb-1 flex items-center justify-between gap-1">
                <div className="flex min-w-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={t(drives.items ? '收起「片段」' : '展开「片段」')}
                    aria-expanded={drives.items}
                    onClick={() => toggleDrive('items')}
                    className="flex h-7 w-5 flex-none items-center justify-center rounded text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
                  >
                    {drives.items ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      ensureDriveOpen('items');
                      onSelectDirectory({ directoryIds: [], allDirectories: true, unclassified: false });
                    }}
                    className={`min-w-0 truncate rounded px-1 py-0.5 text-xs font-semibold ${scope === 'items' ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
                  >
                    {t('片段')}
                  </button>
                </div>
                <div className="flex shrink-0 gap-1">{renderFragmentActions(false)}</div>
              </div>
              {drives.items && (
                <div className="space-y-1">
                  {draggingFragmentId && fragmentMoveAvailable && (
                    <div
                      role="group"
                      aria-label={t('移到根目录')}
                      data-directory-root-drop="true"
                      onDragOver={event => hoverFragmentDir(event, null)}
                      onDrop={event => dropFragmentDir(event, null)}
                      onDragLeave={() => setFragmentDropTarget(undefined)}
                      className={`mb-2 rounded-lg border border-dashed px-2 py-2 text-xs ${fragmentDropTarget === null ? 'border-indigo-500 text-indigo-600 ring-2 ring-indigo-500 dark:text-indigo-300' : 'border-gray-300 text-gray-500 dark:border-gray-700'}`}
                    >
                      {t('移到根目录')}
                    </div>
                  )}
                  {renderFragmentRow('*', t('全部'), t('片段 / 全部'), t('全部'), 0)}
                  {renderFragmentRow('', t('未归类'), t('片段 / 未归类'), t('未归类'), 0)}
                  {visibleFragments.map(node => renderFragmentRow(node.id, node.name, node.path.join(' / '), node.path.join(' / '), node.depth, node))}
                  {fragmentDropTarget !== undefined && fragmentDropTarget !== null && (
                    <p role="status" className="break-words px-2 pt-1 text-xs text-indigo-600 dark:text-indigo-300">
                      {t('移入目录「{0}」', [fragmentTree.find(node => node.id === fragmentDropTarget)?.path.join(' / ') || ''])}
                    </p>
                  )}
                </div>
              )}
            </section>

            <div className="my-2 border-t border-gray-200/80 dark:border-gray-800" />

            <section aria-label={t('组合')} className="space-y-1">
              <div className="mb-1 flex items-center justify-between gap-1">
                <div className="flex min-w-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={t(drives.saved ? '收起「组合」' : '展开「组合」')}
                    aria-expanded={drives.saved}
                    onClick={() => toggleDrive('saved')}
                    className="flex h-7 w-5 flex-none items-center justify-center rounded text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
                  >
                    {drives.saved ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      ensureDriveOpen('saved');
                      onSelectCategory({ category: null, unclassified: false });
                    }}
                    className={`min-w-0 truncate rounded px-1 py-0.5 text-xs font-semibold ${scope === 'saved' ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
                  >
                    {t('组合')}
                  </button>
                </div>
                <div className="flex shrink-0 gap-1">{renderCategoryActions(false)}</div>
              </div>
              {drives.saved && (
                <div className="space-y-1">
                  {draggingCategoryId && comboMoveAvailable && (
                    <div
                      role="group"
                      aria-label={t('移到根目录')}
                      data-directory-root-drop="true"
                      onDragOver={event => hoverCategoryDir(event, null)}
                      onDrop={event => dropCategoryDir(event, null)}
                      onDragLeave={() => setCategoryDropTarget(undefined)}
                      className={`mb-2 rounded-lg border border-dashed px-2 py-2 text-xs ${categoryDropTarget === null ? 'border-indigo-500 text-indigo-600 ring-2 ring-indigo-500 dark:text-indigo-300' : 'border-gray-300 text-gray-500 dark:border-gray-700'}`}
                    >
                      {t('移到根目录')}
                    </div>
                  )}
                  {renderCategoryRow('*', t('全部'), t('组合 / 全部'), t('全部'), 0)}
                  {renderCategoryRow('', t('未归类'), t('组合 / 未归类'), t('未归类'), 0)}
                  {visibleCategories.map(node => renderCategoryRow(node.id, node.name, t('文件夹「{0}」', [node.id]), node.path.join(' / '), node.depth, node))}
                  {categoryDropTarget !== undefined && categoryDropTarget !== null && (
                    <p role="status" className="break-words px-2 pt-1 text-xs text-indigo-600 dark:text-indigo-300">
                      {t('移入目录「{0}」', [categoryFlat.find(node => node.id === categoryDropTarget)?.path.join(' / ') || ''])}
                    </p>
                  )}
                </div>
              )}
            </section>
          </nav>
        </div>
      </aside>
      {dialogNode}
    </>
  );
}

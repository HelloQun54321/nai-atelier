// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  closeOtherTabsInState,
  closeTabInState,
  closeTabsToRightInState,
  createEditTab,
  createPlaygroundDraftId,
  createPlaygroundTab,
  createViewTab,
  DEFAULT_PLAYGROUND_ID,
  isPlaygroundChainId,
  loadWorkspaceTabsState,
  openOrActivateTab,
  renameTabInState,
  reorderTabInState,
  replaceTabInState,
  saveWorkspaceTabsState,
  WORKSPACE_TABS_STORAGE_KEY,
} from '../../services/workspaceTabs';

describe('workspaceTabs', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('recognizes default playground and isolated playground draft IDs', () => {
    expect(isPlaygroundChainId('playground')).toBe(true);
    expect(isPlaygroundChainId(createPlaygroundDraftId())).toBe(true);
    expect(isPlaygroundChainId('playground:draft-1')).toBe(true);
    expect(isPlaygroundChainId('chain-123')).toBe(false);
    expect(isPlaygroundChainId('')).toBe(false);
    expect(isPlaygroundChainId(undefined)).toBe(false);
  });

  it('creates numbered draft tabs without colliding with existing titles', () => {
    const first = createPlaygroundTab({ existingTabs: [] });
    expect(first.chainId).toBe(DEFAULT_PLAYGROUND_ID);
    expect(first.title).toBe('实验室');

    const second = createPlaygroundTab({ existingTabs: [first] });
    expect(second.chainId).not.toBe(DEFAULT_PLAYGROUND_ID);
    expect(isPlaygroundChainId(second.chainId)).toBe(true);
    expect(second.title).toBe('草稿 2');

    const renamedSecond = { ...second, title: '草稿 3' };
    const third = createPlaygroundTab({ existingTabs: [first, renamedSecond] });
    expect(third.title).toBe('草稿 4');
  });

  it('opens new tabs, activates existing ones, and inserts after active when requested', () => {
    const listTab = createViewTab('list');
    const historyTab = createViewTab('history');
    let state = { tabs: [listTab, historyTab], activeTabId: listTab.id };

    const editTab = createEditTab('style-1', '画风 1');
    state = openOrActivateTab(state, editTab, { insertAfterActive: true });
    expect(state.tabs.map(t => t.id)).toEqual([listTab.id, editTab.id, historyTab.id]);
    expect(state.activeTabId).toBe(editTab.id);

    // Re-opening existing edit tab activates it without duplicating
    const again = openOrActivateTab(state, createEditTab('style-1', '画风 1'));
    expect(again.tabs).toHaveLength(3);
    expect(again.activeTabId).toBe(editTab.id);
  });

  it('closes active tab cleanly, falls back to list when last tab closes, and supports batch close', () => {
    const listTab = createViewTab('list');
    const editA = createEditTab('a', 'A');
    const editB = createEditTab('b', 'B');
    const state = { tabs: [listTab, editA, editB], activeTabId: editA.id };

    const afterCloseActive = closeTabInState(state, editA.id);
    expect(afterCloseActive.tabs.map(t => t.id)).toEqual([listTab.id, editB.id]);
    expect(afterCloseActive.activeTabId).toBe(editB.id);

    const afterCloseOthers = closeOtherTabsInState(state, editA.id);
    expect(afterCloseOthers.tabs.map(t => t.id)).toEqual([editA.id]);
    expect(afterCloseOthers.activeTabId).toBe(editA.id);

    const afterCloseLast = closeTabInState(afterCloseOthers, editA.id, 'list');
    expect(afterCloseLast.tabs).toHaveLength(1);
    expect(afterCloseLast.tabs[0].view).toBe('list');

    const afterCloseRight = closeTabsToRightInState({ tabs: [listTab, editA, editB], activeTabId: editB.id }, listTab.id);
    expect(afterCloseRight.tabs.map(t => t.id)).toEqual([listTab.id]);
    expect(afterCloseRight.activeTabId).toBe(listTab.id);
  });

  it('reorders, renames, and promotes draft tabs in-place without duplicates', () => {
    const listTab = createViewTab('list');
    const draftTab = createPlaygroundTab({ draftId: 'playground:d1', title: '草稿 2' });
    const historyTab = createViewTab('history');
    let state = { tabs: [listTab, draftTab, historyTab], activeTabId: draftTab.id };

    state = renameTabInState(state, draftTab.id, ' 赛博试跑 ');
    expect(state.tabs[1].title).toBe('赛博试跑');

    state = reorderTabInState(state, historyTab.id, listTab.id);
    expect(state.tabs.map(t => t.id)).toEqual([historyTab.id, listTab.id, draftTab.id]);

    const promoted = createEditTab('style-99', '赛博定稿');
    state = replaceTabInState(state, draftTab.id, promoted);
    expect(state.tabs.map(t => t.id)).toEqual([historyTab.id, listTab.id, promoted.id]);
    expect(state.activeTabId).toBe(promoted.id);

    // Replacing a draft with an already-open style chain activates the existing tab and drops the draft
    const draft2 = createPlaygroundTab({ draftId: 'playground:d2', title: '草稿 3' });
    state = openOrActivateTab(state, draft2);
    state = replaceTabInState(state, draft2.id, createEditTab('style-99', '赛博定稿'));
    expect(state.tabs.filter(t => t.id === promoted.id)).toHaveLength(1);
    expect(state.activeTabId).toBe(promoted.id);
  });

  it('persists tabs to localStorage and recovers safely from malformed data', () => {
    const listTab = createViewTab('list');
    const draftTab = createPlaygroundTab({ draftId: 'playground:abc', title: '实验草稿' });
    const editTab = createEditTab('style-7', '水彩风');
    const state = { tabs: [listTab, draftTab, editTab], activeTabId: draftTab.id };

    saveWorkspaceTabsState(state);
    const loaded = loadWorkspaceTabsState('list');
    expect(loaded.tabs.map(t => t.id)).toEqual([listTab.id, draftTab.id, editTab.id]);
    expect(loaded.activeTabId).toBe(draftTab.id);

    window.localStorage.setItem(WORKSPACE_TABS_STORAGE_KEY, '{broken json');
    const recovered = loadWorkspaceTabsState('history');
    expect(recovered.tabs).toHaveLength(1);
    expect(recovered.tabs[0].view).toBe('history');
  });
});

import { create } from 'zustand';

import { sessionKill } from '@/sync/ops';
import { storage } from '@/sync/storage';

import { projectTitle } from './tabProjectLabel';
import { loadPaneLayout, savePaneLayout, type PersistedLayout } from './panePersistence';
import { reconcileLayout } from './layoutReconcile';
import {
    collectLeaves,
    countLeaves,
    findLeaf,
    findSplit,
    isBrowserLeaf,
    isDocLeaf,
    maxIdSuffix,
    moveLeaf,
    neighbourLeafId,
    pruneMissingSessions,
    removeLeaf,
    resizeSplit,
    resolvePendingLeaf,
    setLeafDoc,
    setLeafPending,
    setLeafSession,
    splitLeaf,
    stripPendingLeaves,
    type PaneLeaf,
    type PaneNode,
    type PanePending,
    type SplitDirection,
} from './paneTree';

export type { PaneLeaf, PaneNode, PaneSplit, SplitDirection } from './paneTree';

export interface Tab {
    id: string;
    name: string | null;
    nameByUser: boolean;
    root: PaneNode | null;
    focusedLeafId: string | null;
    hiddenLeaves: HiddenPane[];
}

export interface HiddenPane {
    leaf: PaneLeaf;
    restoreRoot: PaneNode;
    visibleRoot: PaneNode | null;
    hiddenAt: number;
}

interface PanesState {
    tabs: Tab[];
    activeTabId: string | null;

    root: PaneNode | null;
    focusedLeafId: string | null;

    highlightedPane: { tabId: string; leafId: string; expiresAt: number } | null;

    claimedSessionIds: string[];

    expandedTabIds: string[];

    openSession: (sessionId: string) => void;
    syncRouteSession: (sessionId: string) => void;
    adoptIntoFocusedPane: (sessionId: string) => void;
    split: (direction: SplitDirection, sessionId?: string) => void;
    splitPending: (
        direction: SplitDirection,
        ctx: { machineId: string; directory: string; agent?: string },
    ) => string | null;
    resolvePendingPane: (leafId: string, sessionId: string) => boolean;
    failPendingPane: (leafId: string, message: string) => void;
    restartPendingPane: (leafId: string) => void;
    addBrowserPane: (machineId: string, tabId?: string) => string | null;
    addDocPane: (sessionId: string, docId?: string, tabId?: string) => string | null;
    setPaneDoc: (leafId: string, docId: string) => void;
    closeLeaf: (leafId: string) => void;
    hideLeaf: (leafId: string) => void;
    unhideLeaf: (tabId: string, leafId: string) => void;
    discardHiddenLeaf: (tabId: string, leafId: string) => void;
    detachSessionPane: (sessionId: string) => { tabId: string; tabName: string | null } | null;
    closeLeafAndStopSession: (leafId: string) => void;
    closeFocusedPane: () => void;
    focusLeaf: (leafId: string) => void;
    highlightPane: (tabId: string, leafId: string, ttlMs?: number) => void;
    claimSession: (sessionId: string) => void;
    releaseSession: (sessionId: string) => void;
    beginResize: (splitId: string) => number[] | null;
    movePane: (sourceId: string, targetId: string, zone: import('./paneTree').DropZone) => void;
    resize: (splitId: string, index: number, delta: number, base: number[]) => void;
    commitActiveRoot: () => void;
    pruneSessions: (sessionExists: (sessionId: string) => boolean) => void;

    newTab: (sessionId: string) => string;
    newTabPending: (pending: PanePending) => string;
    addPaneToTab: (tabId: string, sessionId: string) => void;
    switchTab: (tabId: string) => void;
    toggleTabExpanded: (tabId: string) => void;
    closeTab: (tabId: string) => void;
    moveTab: (tabId: string, toIndex: number) => void;
    renameTab: (tabId: string, name: string) => void;
    applyRemoteLayout: (incoming: PersistedLayout) => void;
    reset: () => void;
}

const persisted = loadPaneLayout();

let counter = Math.max(0, ...(persisted?.tabs ?? []).map((t) => maxIdSuffix(t.root)));
const nextId = (prefix: string) => `${prefix}-${(counter += 1)}`;

const HIGHLIGHT_MS = 2500;

function toPersisted(
    tabs: Tab[],
    activeTabId: string | null,
    claimedSessionIds: string[],
    expandedTabIds: string[],
) {
    const withLayout = tabs
        .map((t) => (t.root ? { ...t, root: stripPendingLeaves(t.root) } : t))
        .filter((t): t is Tab & { root: PaneNode } => t.root !== null);
    if (withLayout.length === 0) return null;
    const active = withLayout.some((t) => t.id === activeTabId) ? activeTabId : withLayout[0].id;
    const live = new Set(withLayout.map((t) => t.id));
    return {
        tabs: withLayout,
        activeTabId: active,
        claimedSessionIds,
        expandedTabIds: expandedTabIds.filter((id) => live.has(id)),
    };
}

function makeTab(root: PaneNode | null, focusedLeafId: string | null): Tab {
    return { id: nextId('tab'), name: null, nameByUser: false, root, focusedLeafId, hiddenLeaves: [] };
}

function findTabForSession(tabs: Tab[], sessionId: string): Tab | null {
    return tabs.find((t) => (
        collectLeaves(t.root).some((l) => l.sessionId === sessionId)
        || t.hiddenLeaves.some((h) => h.leaf.sessionId === sessionId)
    )) ?? null;
}

function rootEquals(a: PaneNode | null, b: PaneNode | null): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

export const usePanesStore = create<PanesState>((set, get) => {
    function commit(tabs: Tab[], activeTabId: string | null) {
        const active = tabs.find((t) => t.id === activeTabId) ?? null;
        set({
            tabs,
            activeTabId: active?.id ?? null,
            root: active?.root ?? null,
            focusedLeafId: active?.focusedLeafId ?? null,
        });
        savePaneLayout(toPersisted(tabs, active?.id ?? null, get().claimedSessionIds, get().expandedTabIds));
    }

    function currentTabs(): Tab[] {
        const { tabs, activeTabId, root } = get();
        const index = tabs.findIndex((t) => t.id === activeTabId);
        if (index === -1 || tabs[index].root === root) return tabs;
        const next = [...tabs];
        next[index] = { ...tabs[index], root };
        return next;
    }

    function setClaims(claimedSessionIds: string[]) {
        set({ claimedSessionIds });
        const { tabs, activeTabId, expandedTabIds } = get();
        savePaneLayout(toPersisted(tabs, activeTabId, claimedSessionIds, expandedTabIds));
    }

    function closeAndStopSessions(sessionIds: string[], apply: () => void) {
        const claimed = [...get().claimedSessionIds];
        for (const id of sessionIds) if (!claimed.includes(id)) claimed.push(id);
        setClaims(claimed);

        apply();

        const stillShown = tabMemberSessionIds(get().tabs);
        const unique = [...new Set(sessionIds)];
        const survivors = unique.filter((id) => stillShown.has(id));
        if (survivors.length > 0) {
            setClaims(get().claimedSessionIds.filter((id) => !survivors.includes(id)));
        }
        for (const id of unique.filter((id) => !stillShown.has(id))) {
            void sessionKill(id).catch(() => { });
        }
    }

    function updateActive(fn: (tab: Tab) => Tab) {
        const tabs = currentTabs();
        const { activeTabId } = get();
        const index = tabs.findIndex((t) => t.id === activeTabId);
        if (index === -1) return;
        const next = [...tabs];
        next[index] = fn(tabs[index]);
        commit(next, activeTabId);
    }

    const initialTabs: Tab[] = (persisted?.tabs ?? []).map((tab) => ({
        ...tab,
        hiddenLeaves: tab.hiddenLeaves ?? [],
    }));
    const initialActive = persisted?.activeTabId ?? initialTabs[0]?.id ?? null;
    const initialActiveTab = initialTabs.find((t) => t.id === initialActive) ?? null;

    return {
        tabs: initialTabs,
        activeTabId: initialActive,
        root: initialActiveTab?.root ?? null,
        focusedLeafId: initialActiveTab?.focusedLeafId ?? null,
        highlightedPane: null,
        claimedSessionIds: persisted?.claimedSessionIds ?? [],
        expandedTabIds: persisted?.expandedTabIds ?? [],

        openSession: (sessionId: string) => {
            const tabs = currentTabs();
            const owner = findTabForSession(tabs, sessionId);
            if (!owner) {
                get().newTab(sessionId);
                return;
            }

            const leaves = collectLeaves(owner.root);
            const hidden = owner.hiddenLeaves.find((h) => h.leaf.sessionId === sessionId);
            if (hidden) {
                get().unhideLeaf(owner.id, hidden.leaf.id);
                get().openSession(sessionId);
                return;
            }
            const leaf = leaves.find((l) => l.id === owner.focusedLeafId && l.sessionId === sessionId)
                ?? leaves.find((l) => l.sessionId === sessionId);
            if (!leaf) return;

            if (owner.id === get().activeTabId && owner.focusedLeafId === leaf.id) return;

            const next = owner.focusedLeafId === leaf.id
                ? tabs
                : tabs.map((t) => (t.id === owner.id ? { ...t, focusedLeafId: leaf.id } : t));
            commit(next, owner.id);
        },

        syncRouteSession: (sessionId: string) => {
            const { tabs, activeTabId } = get();

            if (findTabForSession(tabs, sessionId)) {
                get().openSession(sessionId);
                return;
            }

            get().newTab(sessionId);
        },

        adoptIntoFocusedPane: (sessionId: string) => {
            const { tabs, activeTabId } = get();
            if (!activeTabId || tabs.length === 0) {
                get().newTab(sessionId);
                return;
            }

            updateActive((tab) => {
                if (!tab.root) {
                    const leaf: PaneLeaf = { type: 'leaf', id: nextId('pane'), sessionId };
                    return { ...tab, root: leaf, focusedLeafId: leaf.id };
                }
                const targetId = (tab.focusedLeafId && findLeaf(tab.root, tab.focusedLeafId)?.id)
                    ?? collectLeaves(tab.root)[0]?.id;
                if (!targetId) return tab;

                const root = setLeafSession(tab.root, targetId, sessionId);
                if (root === tab.root && tab.focusedLeafId === targetId) return tab;
                return { ...tab, root, focusedLeafId: targetId };
            });
            get().releaseSession(sessionId);
        },

        split: (direction: SplitDirection, sessionId?: string) => {
            updateActive((tab) => {
                if (!tab.root) return tab;
                const target = (tab.focusedLeafId && findLeaf(tab.root, tab.focusedLeafId))
                    ?? collectLeaves(tab.root)[0];
                if (!target) return tab;

                const newLeaf: PaneLeaf = {
                    type: 'leaf',
                    id: nextId('pane'),
                    sessionId: sessionId ?? target.sessionId,
                };
                return {
                    ...tab,
                    root: splitLeaf(tab.root, target.id, direction, newLeaf, nextId('split')),
                    focusedLeafId: newLeaf.id,
                };
            });
            if (sessionId) get().releaseSession(sessionId);
        },

        splitPending: (direction, ctx) => {
            const { root } = get();
            if (!root) return null;
            if (!((get().focusedLeafId && findLeaf(root, get().focusedLeafId!)) ?? collectLeaves(root)[0])) {
                return null;
            }

            const newLeaf: PaneLeaf = {
                type: 'leaf',
                id: nextId('pane'),
                sessionId: '',
                pending: {
                    state: 'spawning',
                    machineId: ctx.machineId,
                    directory: ctx.directory,
                    agent: ctx.agent,
                },
            };

            updateActive((tab) => {
                if (!tab.root) return tab;
                const target = (tab.focusedLeafId && findLeaf(tab.root, tab.focusedLeafId))
                    ?? collectLeaves(tab.root)[0];
                if (!target) return tab;
                return {
                    ...tab,
                    root: splitLeaf(tab.root, target.id, direction, newLeaf, nextId('split')),
                    focusedLeafId: newLeaf.id,
                };
            });

            return findLeaf(get().root, newLeaf.id) ? newLeaf.id : null;
        },

        resolvePendingPane: (leafId, sessionId) => {
            const tabs = currentTabs();
            const index = tabs.findIndex((t) => t.root && findLeaf(t.root, leafId));
            if (index === -1) return false;

            const tab = tabs[index];
            const leaf = findLeaf(tab.root, leafId);
            if (leaf && !leaf.pending && leaf.sessionId === sessionId) return true;

            const root = resolvePendingLeaf(tab.root!, leafId, sessionId);
            const next = [...tabs];
            next[index] = { ...tab, root };
            commit(next, get().activeTabId);
            get().releaseSession(sessionId);
            return true;
        },

        failPendingPane: (leafId, message) => {
            const tabs = currentTabs();
            const index = tabs.findIndex((t) => t.root && findLeaf(t.root, leafId));
            if (index === -1) return;

            const tab = tabs[index];
            const leaf = findLeaf(tab.root, leafId);
            if (!leaf?.pending) return;

            const pending: PanePending = { ...leaf.pending, state: 'error', message };
            const next = [...tabs];
            next[index] = { ...tab, root: setLeafPending(tab.root!, leafId, pending) };
            commit(next, get().activeTabId);
        },

        restartPendingPane: (leafId) => {
            const tabs = currentTabs();
            const index = tabs.findIndex((t) => t.root && findLeaf(t.root, leafId));
            if (index === -1) return;

            const tab = tabs[index];
            const leaf = findLeaf(tab.root, leafId);
            if (!leaf?.pending) return;

            const pending: PanePending = { ...leaf.pending, state: 'spawning', message: undefined };
            const next = [...tabs];
            next[index] = { ...tab, root: setLeafPending(tab.root!, leafId, pending) };
            commit(next, get().activeTabId);
        },

        addBrowserPane: (machineId: string, tabId?: string) => {
            let tabs = currentTabs();
            let targetId = tabId ?? get().activeTabId;
            let index = tabs.findIndex((t) => t.id === targetId);
            if (index === -1) {
                if (tabId) return null;
                const fresh = makeTab(null, null);
                commit([...tabs, fresh], fresh.id);
                tabs = currentTabs();
                targetId = fresh.id;
                index = tabs.findIndex((t) => t.id === targetId);
                if (index === -1) return null;
            }
            const tab = tabs[index];

            const existing = collectLeaves(tab.root).find(isBrowserLeaf);
            if (existing) {
                if (tabId) return existing.id;
                const next = [...tabs];
                next[index] = { ...tab, focusedLeafId: existing.id };
                commit(next, get().activeTabId);
                return existing.id;
            }

            const leaf: PaneLeaf = {
                type: 'leaf',
                id: nextId('pane'),
                kind: 'browser',
                sessionId: '',
                machineId,
            };
            const next = [...tabs];
            if (!tab.root) {
                next[index] = { ...tab, root: leaf, focusedLeafId: leaf.id };
            } else {
                const target = (tab.focusedLeafId && findLeaf(tab.root, tab.focusedLeafId))
                    ?? collectLeaves(tab.root)[0];
                if (!target) return null;
                next[index] = {
                    ...tab,
                    root: splitLeaf(tab.root, target.id, 'row', leaf, nextId('split')),
                    focusedLeafId: tabId ? tab.focusedLeafId : leaf.id,
                };
            }
            commit(next, get().activeTabId);
            return leaf.id;
        },

        addDocPane: (sessionId: string, docId?: string, tabId?: string) => {
            const tabs = currentTabs();
            const targetId = tabId ?? get().activeTabId;
            const index = tabs.findIndex((t) => t.id === targetId);
            if (index === -1) return null;
            const tab = tabs[index];

            const existing = collectLeaves(tab.root).find(isDocLeaf);
            if (existing) {
                const next = [...tabs];
                next[index] = {
                    ...tab,
                    root: docId && tab.root ? setLeafDoc(tab.root, existing.id, docId) : tab.root,
                    focusedLeafId: existing.id,
                };
                commit(next, get().activeTabId);
                return existing.id;
            }

            const leaf: PaneLeaf = {
                type: 'leaf',
                id: nextId('pane'),
                kind: 'doc',
                sessionId,
                ...(docId ? { docId } : {}),
            };
            const next = [...tabs];
            if (!tab.root) {
                next[index] = { ...tab, root: leaf, focusedLeafId: leaf.id };
            } else {
                const target = (tab.focusedLeafId && findLeaf(tab.root, tab.focusedLeafId))
                    ?? collectLeaves(tab.root)[0];
                if (!target) return null;
                next[index] = {
                    ...tab,
                    root: splitLeaf(tab.root, target.id, 'row', leaf, nextId('split')),
                    focusedLeafId: leaf.id,
                };
            }
            commit(next, get().activeTabId);
            return leaf.id;
        },

        setPaneDoc: (leafId: string, docId: string) => {
            const tabs = currentTabs();
            const index = tabs.findIndex((tab) => tab.root && findLeaf(tab.root, leafId));
            if (index === -1) return;
            const tab = tabs[index];
            const leaf = findLeaf(tab.root!, leafId);
            if (!leaf || !isDocLeaf(leaf)) return;
            const root = setLeafDoc(tab.root!, leafId, docId);
            if (root === tab.root) return;
            const next = [...tabs];
            next[index] = { ...tab, root };
            commit(next, get().activeTabId);
        },

        detachSessionPane: (sessionId) => {
            const tabs = currentTabs();
            for (const tab of tabs) {
                if (!tab.root) continue;
                const leaf = collectLeaves(tab.root).find((l) => l.sessionId === sessionId);
                if (!leaf) continue;

                const home = { tabId: tab.id, tabName: tab.name };

                if (countLeaves(tab.root) <= 1) {
                    if (tabs.length <= 1) {
                        const next = tabs.map((t) => (
                            t.id === tab.id ? { ...t, root: null, focusedLeafId: null } : t
                        ));
                        commit(next, get().activeTabId);
                        return home;
                    }
                    const next = tabs.filter((t) => t.id !== tab.id);
                    const nextActive = get().activeTabId === tab.id
                        ? (next[0]?.id ?? null)
                        : get().activeTabId;
                    commit(next, nextActive);
                    return home;
                }

                const fallbackFocus = neighbourLeafId(tab.root, leaf.id);
                const root = removeLeaf(tab.root, leaf.id);
                if (!root) return null;
                const next = tabs.map((t) => (
                    t.id === tab.id
                        ? {
                            ...t,
                            root,
                            focusedLeafId: t.focusedLeafId === leaf.id ? fallbackFocus : t.focusedLeafId,
                        }
                        : t
                ));
                commit(next, get().activeTabId);
                return home;
            }
            return null;
        },

        closeLeaf: (leafId: string) => {
            const tabs = currentTabs();
            const { activeTabId } = get();
            const tab = tabs.find((t) => t.id === activeTabId);
            if (!tab?.root) return;
            if (!findLeaf(tab.root, leafId)) return;

            if (countLeaves(tab.root) <= 1) {
                if (tabs.length <= 1) return;
                get().closeTab(tab.id);
                return;
            }

            const fallbackFocus = neighbourLeafId(tab.root, leafId);
            const root = removeLeaf(tab.root, leafId);
            if (!root) return;

            updateActive((t) => ({
                ...t,
                root,
                focusedLeafId: t.focusedLeafId === leafId ? fallbackFocus : t.focusedLeafId,
            }));
        },

        hideLeaf: (leafId: string) => {
            const tabs = currentTabs();
            const { activeTabId } = get();
            const index = tabs.findIndex((t) => t.id === activeTabId);
            if (index === -1) return;
            const tab = tabs[index];
            if (!tab.root) return;
            const leaf = findLeaf(tab.root, leafId);
            if (!leaf || leaf.pending || !leaf.sessionId) return;

            const visibleRoot = removeLeaf(tab.root, leafId);
            const fallbackFocus = visibleRoot ? neighbourLeafId(tab.root, leafId) : null;
            const hidden: HiddenPane = {
                leaf,
                restoreRoot: tab.root,
                visibleRoot,
                hiddenAt: Date.now(),
            };
            const next = [...tabs];
            next[index] = {
                ...tab,
                root: visibleRoot,
                focusedLeafId: tab.focusedLeafId === leafId ? fallbackFocus : tab.focusedLeafId,
                hiddenLeaves: [
                    hidden,
                    ...tab.hiddenLeaves.filter((h) => h.leaf.id !== leafId),
                ],
            };
            commit(next, activeTabId);
        },

        unhideLeaf: (tabId: string, leafId: string) => {
            const tabs = currentTabs();
            const index = tabs.findIndex((t) => t.id === tabId);
            if (index === -1) return;
            const tab = tabs[index];
            const hidden = tab.hiddenLeaves.find((h) => h.leaf.id === leafId);
            if (!hidden) return;

            let root: PaneNode | null = null;
            if (rootEquals(tab.root, hidden.visibleRoot)) {
                root = hidden.restoreRoot;
            } else if (!tab.root) {
                root = hidden.leaf;
            } else {
                const target = (tab.focusedLeafId && findLeaf(tab.root, tab.focusedLeafId))
                    ?? collectLeaves(tab.root)[0];
                root = target
                    ? splitLeaf(tab.root, target.id, 'row', hidden.leaf, nextId('split'))
                    : hidden.leaf;
            }

            const next = [...tabs];
            next[index] = {
                ...tab,
                root,
                focusedLeafId: hidden.leaf.id,
                hiddenLeaves: tab.hiddenLeaves.filter((h) => h.leaf.id !== leafId),
            };
            commit(next, tabId);
        },

        discardHiddenLeaf: (tabId: string, leafId: string) => {
            const tabs = currentTabs();
            const index = tabs.findIndex((t) => t.id === tabId);
            if (index === -1) return;
            const tab = tabs[index];
            if (!tab.hiddenLeaves.some((h) => h.leaf.id === leafId)) return;

            const hiddenLeaves = tab.hiddenLeaves.filter((h) => h.leaf.id !== leafId);
            if (!tab.root && hiddenLeaves.length === 0) {
                const next = tabs.filter((t) => t.id !== tabId);
                commit(next, get().activeTabId === tabId ? next[0]?.id ?? null : get().activeTabId);
                return;
            }
            const next = [...tabs];
            next[index] = { ...tab, hiddenLeaves };
            commit(next, get().activeTabId);
        },

        closeLeafAndStopSession: (leafId: string) => {
            const { root } = get();
            if (!root) return;

            const leaves = collectLeaves(root);
            if (leaves.length <= 1) return;

            const leaf = leaves.find((l) => l.id === leafId);
            if (!leaf) return;

            if (leaf.pending || !leaf.sessionId) {
                get().closeLeaf(leafId);
                return;
            }

            closeAndStopSessions([leaf.sessionId], () => get().closeLeaf(leafId));
        },

        closeFocusedPane: () => {
            const { focusedLeafId } = get();
            if (focusedLeafId) get().closeLeaf(focusedLeafId);
        },

        focusLeaf: (leafId: string) => {
            if (get().focusedLeafId === leafId) return;
            updateActive((tab) => ({ ...tab, focusedLeafId: leafId }));
        },

        highlightPane: (tabId: string, leafId: string, ttlMs = HIGHLIGHT_MS) => {
            const expiresAt = Date.now() + ttlMs;
            set({ highlightedPane: { tabId, leafId, expiresAt } });
            setTimeout(() => {
                const current = get().highlightedPane;
                if (current && current.leafId === leafId && current.expiresAt <= Date.now()) {
                    set({ highlightedPane: null });
                }
            }, ttlMs + 20);
        },

        claimSession: (sessionId: string) => {
            const { claimedSessionIds } = get();
            if (claimedSessionIds.includes(sessionId)) return;
            setClaims([...claimedSessionIds, sessionId]);
        },

        releaseSession: (sessionId: string) => {
            const { claimedSessionIds } = get();
            if (!claimedSessionIds.includes(sessionId)) return;
            setClaims(claimedSessionIds.filter((id) => id !== sessionId));
        },

        beginResize: (splitId: string) => findSplit(get().root, splitId)?.sizes.slice() ?? null,

        movePane: (sourceId, targetId, zone) => {
            updateActive((tab) => {
                if (!tab.root) return tab;
                const next = moveLeaf(tab.root, sourceId, targetId, zone, nextId('split'));
                if (next === tab.root) return tab;
                return { ...tab, root: next, focusedLeafId: zone === 'center' ? targetId : sourceId };
            });
        },

        resize: (splitId: string, index: number, delta: number, base: number[]) => {
            const { root } = get();
            if (!root) return;
            const next = resizeSplit(root, splitId, index, delta, base);
            if (next === root) return;
            set({ root: next });
        },

        commitActiveRoot: () => {
            const tabs = currentTabs();
            commit(tabs, get().activeTabId);
        },

        pruneSessions: (sessionExists: (sessionId: string) => boolean) => {
            const staleClaims = get().claimedSessionIds.filter((id) => !sessionExists(id));
            if (staleClaims.length > 0) {
                setClaims(get().claimedSessionIds.filter((id) => sessionExists(id)));
            }

            const tabs = currentTabs();
            const { activeTabId } = get();
            if (tabs.length === 0) return;

            let changed = false;
            const next: Tab[] = [];
            for (const tab of tabs) {
                const hiddenLeaves = tab.hiddenLeaves.filter((h) => sessionExists(h.leaf.sessionId));
                const hiddenChanged = hiddenLeaves.length !== tab.hiddenLeaves.length;
                if (!tab.root) {
                    if (hiddenLeaves.length > 0) next.push(hiddenChanged ? { ...tab, hiddenLeaves } : tab);
                    changed = changed || hiddenChanged;
                    continue;
                }
                const root = pruneMissingSessions(tab.root, sessionExists);
                if (root === tab.root && !hiddenChanged) { next.push(tab); continue; }
                changed = true;
                if (!root && tab.hiddenLeaves.length === 0) continue;
                if (!root && hiddenLeaves.length === 0) continue;
                const focusStillThere = tab.focusedLeafId && findLeaf(root, tab.focusedLeafId);
                next.push({
                    ...tab,
                    root,
                    hiddenLeaves,
                    focusedLeafId: focusStillThere
                        ? tab.focusedLeafId
                        : collectLeaves(root)[0]?.id ?? null,
                });
            }
            if (!changed) return;

            const activeStillThere = next.some((t) => t.id === activeTabId);
            commit(next, activeStillThere ? activeTabId : next[0]?.id ?? null);
        },

        newTab: (sessionId: string) => {
            const leaf: PaneLeaf = { type: 'leaf', id: nextId('pane'), sessionId };
            const tab = makeTab(leaf, leaf.id);
            commit([...currentTabs(), tab], tab.id);
            get().releaseSession(sessionId);
            return tab.id;
        },

        newTabPending: (pending) => {
            const leaf: PaneLeaf = { type: 'leaf', id: nextId('pane'), sessionId: '', pending };
            const tab = makeTab(leaf, leaf.id);
            commit([...currentTabs(), tab], tab.id);
            return leaf.id;
        },

        addPaneToTab: (tabId: string, sessionId: string) => {
            const tabs = currentTabs();
            const index = tabs.findIndex((t) => t.id === tabId);
            if (index === -1) return;

            const tab = tabs[index];
            const leaf: PaneLeaf = { type: 'leaf', id: nextId('pane'), sessionId };

            const next = [...tabs];
            if (!tab.root) {
                next[index] = { ...tab, root: leaf, focusedLeafId: leaf.id };
            } else {
                const target = (tab.focusedLeafId && findLeaf(tab.root, tab.focusedLeafId))
                    ?? collectLeaves(tab.root)[0];
                if (!target) return;
                next[index] = {
                    ...tab,
                    root: splitLeaf(tab.root, target.id, 'row', leaf, nextId('split')),
                    focusedLeafId: leaf.id,
                };
            }
            commit(next, tabId);
            get().releaseSession(sessionId);
        },

        switchTab: (tabId: string) => {
            const tabs = currentTabs();
            if (tabId === get().activeTabId) return;
            if (!tabs.some((t) => t.id === tabId)) return;
            commit(tabs, tabId);
        },

        toggleTabExpanded: (tabId: string) => {
            const { activeTabId, expandedTabIds, tabs, claimedSessionIds } = get();
            if (tabId === activeTabId) return;
            if (!tabs.some((t) => t.id === tabId)) return;
            const next = expandedTabIds.includes(tabId)
                ? expandedTabIds.filter((id) => id !== tabId)
                : [...expandedTabIds, tabId];
            set({ expandedTabIds: next });
            savePaneLayout(toPersisted(tabs, activeTabId, claimedSessionIds, next));
        },

        closeTab: (tabId: string) => {
            const tabs = currentTabs();
            const { activeTabId } = get();
            if (tabs.length <= 1) return;
            const index = tabs.findIndex((t) => t.id === tabId);
            if (index === -1) return;

            const sessionIds = [
                ...collectLeaves(tabs[index].root),
                ...tabs[index].hiddenLeaves.map((h) => h.leaf),
            ]
                .map((l) => l.sessionId)
                .filter((id) => id.length > 0);
            closeAndStopSessions(sessionIds, () => {
                const next = tabs.filter((t) => t.id !== tabId);
                const nextActive = activeTabId === tabId
                    ? (next[Math.min(index, next.length - 1)]?.id ?? null)
                    : activeTabId;
                commit(next, nextActive);
            });
        },

        moveTab: (tabId: string, toIndex: number) => {
            const tabs = currentTabs();
            const from = tabs.findIndex((t) => t.id === tabId);
            if (from === -1) return;
            const to = Math.max(0, Math.min(tabs.length - 1, Math.trunc(toIndex)));
            if (to === from) return;

            const next = [...tabs];
            const [moved] = next.splice(from, 1);
            next.splice(to, 0, moved);
            commit(next, get().activeTabId);
        },

        renameTab: (tabId: string, name: string) => {
            const trimmed = name.trim();
            const tabs = currentTabs();
            const index = tabs.findIndex((t) => t.id === tabId);
            if (index === -1) return;
            const next = [...tabs];
            next[index] = trimmed
                ? { ...tabs[index], name: trimmed, nameByUser: true }
                : { ...tabs[index], name: null, nameByUser: false };
            commit(next, get().activeTabId);
        },

        applyRemoteLayout: (incoming: PersistedLayout) => {
            const { tabs: curTabs, activeTabId } = get();
            const focusByTab = new Map(curTabs.map((t) => [t.id, t.focusedLeafId] as const));
            const hiddenByTab = new Map(curTabs.map((t) => [t.id, t.hiddenLeaves ?? []] as const));
            const { tabs: reconciled, activeTabId: nextActive } = reconcileLayout(incoming, {
                activeTabId,
                focusByTab,
                hiddenByTab,
            });

            const suffix = (id: string) => {
                const n = Number(id.split('-').pop());
                return Number.isFinite(n) ? n : 0;
            };
            counter = Math.max(
                counter,
                ...reconciled.map((t) => suffix(t.id)),
                ...reconciled.map((t) => maxIdSuffix(t.root)),
            );

            set({ expandedTabIds: incoming.expandedTabIds });
            commit(reconciled as Tab[], nextActive);
        },

        reset: () => {
            set({ claimedSessionIds: [], expandedTabIds: [], highlightedPane: null });
            commit([], null);
        },
    };
});

export function currentPersistedLayout(): PersistedLayout | null {
    const s = usePanesStore.getState();
    const idx = s.tabs.findIndex((t) => t.id === s.activeTabId);
    const tabs = idx !== -1 && s.tabs[idx].root !== s.root
        ? s.tabs.map((t, i) => (i === idx ? { ...t, root: s.root } : t))
        : s.tabs;
    return toPersisted(tabs, s.activeTabId, s.claimedSessionIds, s.expandedTabIds) as PersistedLayout | null;
}

export function persistCurrentLayout(): void {
    usePanesStore.getState().commitActiveRoot();
}

export function tabIdForSession(sessionId: string, tabs?: Tab[]): string | null {
    return findTabForSession(tabs ?? usePanesStore.getState().tabs, sessionId)?.id ?? null;
}

export function tabMemberSessionIds(tabs: Tab[]): Set<string> {
    const ids = new Set<string>();
    for (const tab of tabs) {
        for (const leaf of collectLeaves(tab.root)) ids.add(leaf.sessionId);
        for (const hidden of tab.hiddenLeaves) ids.add(hidden.leaf.sessionId);
    }
    return ids;
}

export function routeTargetSessionId(): string | null {
    const { root, focusedLeafId } = usePanesStore.getState();
    const leaves = collectLeaves(root).filter((l) => !l.pending && l.sessionId);
    return (leaves.find((l) => l.id === focusedLeafId) ?? leaves[0])?.sessionId ?? null;
}

export function openSessionIds(): string[] {
    return collectLeaves(usePanesStore.getState().root).map((l) => l.sessionId);
}

export function tabLabel(tab: Tab, index: number): string {
    if (tab.name) return tab.name;
    const sessions = storage.getState().sessions;
    const project = projectTitle(
        collectLeaves(tab.root).map((leaf) => {
            const meta = sessions[leaf.sessionId]?.metadata;
            return { path: meta?.path, homeDir: meta?.homeDir };
        }),
    );
    return project || `Tab ${index + 1}`;
}

export const PANE_SHORTCUT_LABELS = {
    splitPane: () => 'Split right',
    splitPaneVertical: () => 'Split down',
    closePane: () => 'Close pane',
} as const;

if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).__sagePanes = usePanesStore;
}

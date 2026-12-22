import type { WorkspaceLayoutSync } from '@/sync/settings';

import type { PersistedHiddenPane, PersistedLayout, PersistedTab } from './panePersistence';
import { collectLeaves, type PaneNode } from './paneTree';

export interface LocalFocusState {
    activeTabId: string | null;
    focusByTab: Map<string, string | null>;
    hiddenByTab?: Map<string, PersistedHiddenPane[]>;
}

export function reconcileLayout(
    incoming: PersistedLayout,
    local: LocalFocusState,
): { tabs: PersistedTab[]; activeTabId: string | null } {
    const tabs = incoming.tabs.map((tab) => {
        const leaves = collectLeaves(tab.root);
        const leafIds = new Set(leaves.map((l) => l.id));
        const localFocus = local.focusByTab.get(tab.id);
        const focusedLeafId =
            localFocus && leafIds.has(localFocus) ? localFocus
                : tab.focusedLeafId && leafIds.has(tab.focusedLeafId) ? tab.focusedLeafId
                    : leaves[0]?.id ?? null;

        let hiddenLeaves = tab.hiddenLeaves;
        if (hiddenLeaves === undefined) {
            const localHidden = local.hiddenByTab?.get(tab.id) ?? [];
            const sessionIds = new Set(leaves.map((l) => l.sessionId).filter(Boolean));
            hiddenLeaves = localHidden.filter(
                (h) => !leafIds.has(h.leaf.id) && !(h.leaf.sessionId && sessionIds.has(h.leaf.sessionId)),
            );
        }

        if (focusedLeafId === tab.focusedLeafId && hiddenLeaves === tab.hiddenLeaves) return tab;
        return { ...tab, focusedLeafId, hiddenLeaves };
    });

    const has = (id: string | null): boolean => !!id && tabs.some((t) => t.id === id);
    const activeTabId = has(local.activeTabId)
        ? local.activeTabId
        : has(incoming.activeTabId)
            ? incoming.activeTabId
            : tabs[0]?.id ?? null;

    return { tabs, activeTabId };
}

export function canonicalLayoutJson(layout: PersistedLayout | null): string {
    if (!layout) return 'null';
    return JSON.stringify({
        tabs: layout.tabs.map((t) => ({
            id: t.id,
            name: t.name,
            nameByUser: t.nameByUser,
            root: canonicalNode(t.root),
            hiddenLeaves: (t.hiddenLeaves ?? []).map((h) => ({
                leaf: canonicalNode(h.leaf),
                restoreRoot: canonicalNode(h.restoreRoot),
                visibleRoot: h.visibleRoot ? canonicalNode(h.visibleRoot) : null,
                hiddenAt: h.hiddenAt,
            })),
        })),
        expandedTabIds: layout.expandedTabIds,
    });
}

function canonicalNode(node: PaneNode): unknown {
    if (node.type === 'leaf') {
        if (node.kind === 'browser') {
            return { type: 'leaf', id: node.id, kind: 'browser', sessionId: '', machineId: node.machineId };
        }
        if (node.kind === 'doc') {
            return { type: 'leaf', id: node.id, kind: 'doc', sessionId: node.sessionId, docId: node.docId };
        }
        return { type: 'leaf', id: node.id, sessionId: node.sessionId };
    }
    return {
        type: 'split',
        id: node.id,
        direction: node.direction,
        sizes: node.sizes,
        children: node.children.map(canonicalNode),
    };
}

export function compareEnvelopes(a: WorkspaceLayoutSync, b: WorkspaceLayoutSync): number {
    if (a.rev !== b.rev) return a.rev - b.rev;
    if (a.ts !== b.ts) return a.ts - b.ts;
    if (a.deviceId === b.deviceId) return 0;
    return a.deviceId > b.deviceId ? 1 : -1;
}

export function dropStalePendingLayout<T extends { workspaceLayout?: WorkspaceLayoutSync | null }>(
    server: WorkspaceLayoutSync | null | undefined,
    pending: T,
): T {
    const ours = pending.workspaceLayout;
    if (!ours || !server) return pending;
    if (compareEnvelopes(server, ours) <= 0) return pending;
    const { workspaceLayout: _stale, ...rest } = pending;
    return rest as T;
}

import { useMemo } from 'react';
import { router } from 'expo-router';

import { storage } from '@/sync/storage';

import { collectLeaves, findLeaf } from '@/panes/paneTree';
import { routeTargetSessionId, usePanesStore } from '@/panes/panesStore';

export type DocPaneTarget =
    | { ok: true; sessionId: string; machineId: string }
    | { ok: false; error: string };

export function resolveDocPaneTarget(): DocPaneTarget {
    const store = usePanesStore.getState();
    const tab = store.tabs.find((t) => t.id === store.activeTabId) ?? null;
    if (!tab) return { ok: false, error: 'No workspace tab is open' };

    const sessions = storage.getState().sessions;
    const leaves = tab ? collectLeaves(tab.root) : [];
    const focused = (tab.root && tab.focusedLeafId ? findLeaf(tab.root, tab.focusedLeafId) : null) ?? leaves[0];

    const sessionId = (focused?.sessionId && sessions[focused.sessionId] ? focused.sessionId : null)
        ?? leaves.map((leaf) => leaf.sessionId).find((id) => id && sessions[id])
        ?? null;

    if (!sessionId) {
        return { ok: false, error: 'Open an agent first — documents open beside it.' };
    }
    const machineId = sessions[sessionId]?.metadata?.machineId ?? null;
    if (!machineId) return { ok: false, error: 'That session has no machine to read documents from' };

    return { ok: true, sessionId, machineId };
}

export function openDocPaneForSession(sessionId: string, docId?: string): string | null {
    return usePanesStore.getState().addDocPane(sessionId, docId);
}

export function openDocPane(docId?: string): { ok: boolean; error?: string; leafId?: string } {
    const target = resolveDocPaneTarget();
    if (!target.ok) return { ok: false, error: target.error };

    const leafId = usePanesStore.getState().addDocPane(target.sessionId, docId);
    if (!leafId) return { ok: false, error: 'Could not add the pane' };

    const routeTarget = routeTargetSessionId();
    if (routeTarget) router.navigate(`/session/${encodeURIComponent(routeTarget)}`);
    return { ok: true, leafId };
}

export function useDocPaneAvailability(): { available: boolean; reason: string | null } {
    const tabs = usePanesStore((s) => s.tabs);
    const activeTabId = usePanesStore((s) => s.activeTabId);
    const sessions = storage((s) => s.sessions);

    return useMemo(() => {
        const target = resolveDocPaneTarget();
        return target.ok
            ? { available: true, reason: null }
            : { available: false, reason: target.error };
    }, [tabs, activeTabId, sessions]);
}

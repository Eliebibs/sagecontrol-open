import { useMemo } from 'react';
import { router } from 'expo-router';

import { storage } from '@/sync/storage';
import { isMachineOnline } from '@/utils/machineUtils';
import { collectLeaves, findLeaf } from '@/panes/paneTree';
import { navigateToWorkspacePane } from '@/panes/pane-navigation';
import { usePanesStore } from '@/panes/panesStore';

export type BrowserPaneTarget =
    | { ok: true; machineId: string }
    | { ok: false; error: string };

export function resolveBrowserPaneTarget(): BrowserPaneTarget {
    const store = usePanesStore.getState();
    const tab = store.tabs.find((t) => t.id === store.activeTabId) ?? null;

    const sessions = storage.getState().sessions;
    const leaves = tab ? collectLeaves(tab.root) : [];
    const focused = (tab?.root && tab.focusedLeafId ? findLeaf(tab.root, tab.focusedLeafId) : null) ?? leaves[0];
    let machineId = ((focused?.kind === 'browser' && focused.machineId)
        || (focused?.sessionId && sessions[focused.sessionId]?.metadata?.machineId))
        ?? leaves.map((l) => l.sessionId && sessions[l.sessionId]?.metadata?.machineId).find(Boolean)
        ?? null;

    if (!machineId) {
        const online = Object.values(storage.getState().machines).filter((m) => m && isMachineOnline(m));
        if (online.length === 1) machineId = online[0]!.id;
    }
    if (!machineId) return { ok: false, error: 'No machine to host the browser' };

    return { ok: true, machineId };
}

export function openBrowserPane(): { ok: boolean; error?: string } {
    const target = resolveBrowserPaneTarget();
    if (!target.ok) return { ok: false, error: target.error };

    const leafId = usePanesStore.getState().addBrowserPane(target.machineId);
    if (!leafId) return { ok: false, error: 'Could not add the pane' };

    const tabId = usePanesStore.getState().activeTabId;
    if (!tabId || !navigateToWorkspacePane(router, tabId, leafId, { nativeMode: 'navigate' })) {
        return { ok: false, error: 'Could not reveal the browser pane' };
    }
    return { ok: true };
}

export function useBrowserPaneAvailability(): { available: boolean; reason: string | null } {
    const tabs = usePanesStore((s) => s.tabs);
    const activeTabId = usePanesStore((s) => s.activeTabId);
    const sessions = storage((s) => s.sessions);
    const machines = storage((s) => s.machines);

    return useMemo(() => {
        const target = resolveBrowserPaneTarget();
        return target.ok
            ? { available: true, reason: null }
            : { available: false, reason: target.error };
    }, [tabs, activeTabId, sessions, machines]);
}

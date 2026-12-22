import { storage } from '@/sync/storage';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';

import { watchDocFocus, stopAllDocFocusWatches } from './docFocusBridge';

let started = false;

const active = new Map<string, () => void>();

function reconcile(): void {
    const store = usePanesStore.getState();
    const sessions = storage.getState().sessions;

    const wanted = new Map<string, string>();
    for (const tab of store.tabs) {
        for (const leaf of collectLeaves(tab.root)) {
            if (!leaf.sessionId) continue;
            const machineId = sessions[leaf.sessionId]?.metadata?.machineId;
            if (machineId) wanted.set(leaf.sessionId, machineId);
        }
    }

    for (const [sessionId, stop] of active) {
        if (wanted.has(sessionId)) continue;
        stop();
        active.delete(sessionId);
    }
    for (const [sessionId, machineId] of wanted) {
        if (active.has(sessionId)) continue;
        active.set(sessionId, watchDocFocus(sessionId, machineId));
    }
}

if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).__sageDocs = {
        watching: () => [...active.keys()],
        reconcile: () => reconcile(),
    };
}

export function startDocSync(): void {
    if (started) return;
    started = true;

    reconcile();

    let lastTabs = usePanesStore.getState().tabs;
    usePanesStore.subscribe((state) => {
        if (state.tabs === lastTabs) return;
        lastTabs = state.tabs;
        reconcile();
    });

    let lastSessions = storage.getState().sessions;
    storage.subscribe((state) => {
        if (state.sessions === lastSessions) return;
        lastSessions = state.sessions;
        reconcile();
    });
}

export function stopDocSync(): void {
    stopAllDocFocusWatches();
    active.clear();
    started = false;
}

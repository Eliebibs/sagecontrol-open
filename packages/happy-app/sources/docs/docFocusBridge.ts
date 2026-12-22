import { docWatchRPC, type DocMeta } from '@/sync/ops';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves, isDocLeaf } from '@/panes/paneTree';

import { noteDocChip } from './docChips';

const RETRY_MIN_MS = 2_000;
const RETRY_MAX_MS = 60_000;

type Watch = { cancelled: boolean };

const watches = new Map<string, Watch>();

export function bridgeWatchCount(): number {
    return watches.size;
}

function applyFocus(sessionId: string, meta: DocMeta): void {
    noteDocChip(sessionId, { id: meta.id, title: meta.title });

    const store = usePanesStore.getState();
    const tab = store.tabs.find((t) => t.id === store.activeTabId) ?? null;
    const existing = tab ? collectLeaves(tab.root).find(isDocLeaf) : undefined;

    if (existing) {
        store.setPaneDoc(existing.id, meta.id);
        return;
    }
    store.addDocPane(sessionId, meta.id);
}

async function run(sessionId: string, machineId: string, watch: Watch): Promise<void> {
    let failures = 0;
    while (!watch.cancelled) {
        const result = await docWatchRPC(machineId, sessionId, '__focus__');
        if (watch.cancelled) return;

        if (!result.ok) {
            failures += 1;
            await new Promise((resolve) => setTimeout(resolve, Math.min(RETRY_MIN_MS * 2 ** (failures - 1), RETRY_MAX_MS)));
            continue;
        }
        failures = 0;
        if (result.focus) applyFocus(sessionId, result.focus);
    }
}

export function watchDocFocus(sessionId: string, machineId: string): () => void {
    const existing = watches.get(sessionId);
    if (existing) return () => stop(sessionId);
    const watch: Watch = { cancelled: false };
    watches.set(sessionId, watch);
    void run(sessionId, machineId, watch);
    return () => stop(sessionId);
}

function stop(sessionId: string): void {
    const watch = watches.get(sessionId);
    if (!watch) return;
    watch.cancelled = true;
    watches.delete(sessionId);
}

export function stopAllDocFocusWatches(): void {
    for (const watch of watches.values()) watch.cancelled = true;
    watches.clear();
}

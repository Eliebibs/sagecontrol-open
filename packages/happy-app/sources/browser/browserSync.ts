import type { BrowserTabState } from '@slopus/happy-wire';

import { storage } from '@/sync/storage';
import { browserBindRPC } from '@/sync/ops';

import { collectLeaves } from '@/panes/paneTree';
import { usePanesStore } from '@/panes/panesStore';
import { openBrowserPane } from './openBrowserPane';

const BIND_DEBOUNCE_MS = 500;

let started = false;
let bindTimer: ReturnType<typeof setTimeout> | null = null;
let lastPushedJson = new Map<string, string>();
const handledSummons = new Map<string, number>();
let summonsBaselined = false;

function computeBindings(): Map<string, { sessionId: string; tabId: string }[]> {
    const sessions = storage.getState().sessions;
    const byMachine = new Map<string, { sessionId: string; tabId: string }[]>();
    for (const tab of usePanesStore.getState().tabs) {
        for (const leaf of collectLeaves(tab.root)) {
            if (!leaf.sessionId || leaf.pending) continue;
            const machineId = sessions[leaf.sessionId]?.metadata?.machineId;
            if (!machineId) continue;
            const list = byMachine.get(machineId) ?? [];
            list.push({ sessionId: leaf.sessionId, tabId: tab.id });
            byMachine.set(machineId, list);
        }
    }
    return byMachine;
}

function pushBindings(): void {
    bindTimer = null;
    const byMachine = computeBindings();
    for (const machineId of lastPushedJson.keys()) {
        if (!byMachine.has(machineId)) byMachine.set(machineId, []);
    }
    for (const [machineId, bindings] of byMachine) {
        const json = JSON.stringify(bindings);
        if (lastPushedJson.get(machineId) === json) continue;
        lastPushedJson.set(machineId, json);
        if (bindings.length === 0) lastPushedJson.delete(machineId);
        void browserBindRPC(machineId, bindings).catch(() => {
            lastPushedJson.delete(machineId);
        });
    }
}

function scheduleBindPush(): void {
    if (bindTimer) clearTimeout(bindTimer);
    bindTimer = setTimeout(pushBindings, BIND_DEBOUNCE_MS);
}

function summonPane(machineId: string, tabId: string): void {
    const leafId = usePanesStore.getState().addBrowserPane(machineId, tabId);
    if (leafId) usePanesStore.getState().highlightPane(tabId, leafId);
}

function reconcileSummons(machines: Record<string, { id: string; daemonState?: unknown } | undefined>): void {
    const baselining = !summonsBaselined;
    for (const machine of Object.values(machines)) {
        if (!machine) continue;
        const browsers = (machine.daemonState as { browsers?: unknown } | null | undefined)?.browsers;
        if (!Array.isArray(browsers)) continue;
        for (const entry of browsers as BrowserTabState[]) {
            if (typeof entry?.tabId !== 'string' || typeof entry?.summonSeq !== 'number') continue;
            const key = `${machine.id}:${entry.tabId}`;
            const last = handledSummons.get(key) ?? 0;
            if (entry.summonSeq <= last) continue;
            handledSummons.set(key, entry.summonSeq);
            if (baselining) continue;
            if (entry.tabId.startsWith('session:')) continue;
            summonPane(machine.id, entry.tabId);
        }
    }
    summonsBaselined = true;
}

export function startBrowserSync(): void {
    if (started) return;
    started = true;

    let lastTabs = usePanesStore.getState().tabs;
    usePanesStore.subscribe((state) => {
        if (state.tabs !== lastTabs) {
            lastTabs = state.tabs;
            scheduleBindPush();
        }
    });

    reconcileSummons(storage.getState().machines);
    let lastMachines = storage.getState().machines;
    let lastSessions = storage.getState().sessions;
    storage.subscribe((state) => {
        if (state.machines !== lastMachines) {
            lastMachines = state.machines;
            reconcileSummons(state.machines);
        }
        if (state.sessions !== lastSessions) {
            lastSessions = state.sessions;
            scheduleBindPush();
        }
    });

    scheduleBindPush();

    if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
        (globalThis as Record<string, unknown>).__sageBrowser = {
            machines: () => Object.values(storage.getState().machines)
                .filter(Boolean)
                .map((m) => ({
                    id: m!.id,
                    host: m!.metadata?.host ?? null,
                    running: (m!.daemonState as { status?: string } | null)?.status === 'running',
                    browsers: (m!.daemonState as { browsers?: unknown } | null)?.browsers ?? null,
                })),
            bindings: () => Object.fromEntries(
                [...computeBindings()].map(([machineId, list]) => [machineId, list]),
            ),
            sessions: () => Object.values(storage.getState().sessions)
                .filter(Boolean)
                .map((s) => ({ id: s!.id, active: s!.active, machineId: s!.metadata?.machineId ?? null })),
            openPane: () => openBrowserPane(),
            addPaneToTab: (machineId: string, tabId?: string) =>
                usePanesStore.getState().addBrowserPane(machineId, tabId),
        };
    }
}

export function __resetBrowserSyncForTest(): void {
    if (bindTimer) { clearTimeout(bindTimer); bindTimer = null; }
    started = false;
    lastPushedJson = new Map();
    handledSummons.clear();
    summonsBaselined = false;
}

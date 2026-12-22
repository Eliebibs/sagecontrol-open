import { sync } from '@/sync/sync';
import { storage } from '@/sync/storage';
import type { WorkspaceLayoutSync } from '@/sync/settings';

import {
    getDeviceId,
    getSyncRev,
    parsePersistedLayout,
    setLayoutPublishHook,
    setSyncRev,
    type PersistedLayout,
} from './panePersistence';
import { canonicalLayoutJson, compareEnvelopes } from './layoutReconcile';
import { currentPersistedLayout, usePanesStore } from './panesStore';

const PUBLISH_DEBOUNCE_MS = 400;

let started = false;
let unsub: (() => void) | null = null;

let deviceId = '';
let localRev = 0;
let applyingRemote = false;

let lastSyncedJson = 'null';
let lastAppliedRaw: string | null = null;
let lastApplied: WorkspaceLayoutSync | null = null;
let lastEnvelope: WorkspaceLayoutSync | null = null;

let flushTimer: ReturnType<typeof setTimeout> | null = null;

function safeParseObject(raw: string): Record<string, unknown> | null {
    try {
        const v = JSON.parse(raw);
        return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
    } catch {
        return null;
    }
}

function onLayoutPersisted(layout: PersistedLayout | null): void {
    if (applyingRemote) {
        lastSyncedJson = canonicalLayoutJson(layout);
        return;
    }
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(flushPublish, PUBLISH_DEBOUNCE_MS);
}

function flushPublish(): void {
    flushTimer = null;
    if (applyingRemote) return;

    const layout = currentPersistedLayout();
    const json = canonicalLayoutJson(layout);
    if (json === lastSyncedJson) return;

    if (!layout) {
        lastSyncedJson = json;
        return;
    }

    const held = storage.getState().settings.workspaceLayout ?? null;
    if (held && held.deviceId !== deviceId && (!lastApplied || compareEnvelopes(held, lastApplied) > 0)) {
        return;
    }
    const rev = Math.max(localRev, getSyncRev()) + 1;
    localRev = rev;
    setSyncRev(rev);
    lastSyncedJson = json;

    const envelope: WorkspaceLayoutSync = { rev, deviceId, ts: Date.now(), layout: json };
    lastApplied = envelope;
    sync.applySettings({ workspaceLayout: envelope });
}

function onIncomingEnvelope(env: WorkspaceLayoutSync | null): void {
    if (!env) return;

    if (env.deviceId === deviceId) {
        if (env.rev > localRev) { localRev = env.rev; setSyncRev(localRev); }
        return;
    }

    if (env.layout === lastAppliedRaw) {
        if (!lastApplied || compareEnvelopes(env, lastApplied) > 0) lastApplied = env;
        if (env.rev > localRev) { localRev = env.rev; setSyncRev(localRev); }
        return;
    }

    if (lastApplied && compareEnvelopes(env, lastApplied) <= 0) {
        if (env.rev > localRev) { localRev = env.rev; setSyncRev(localRev); }
        return;
    }

    const layout = parsePersistedLayout(safeParseObject(env.layout));
    if (!layout) return;

    if (canonicalLayoutJson(layout) === lastSyncedJson) {
        lastAppliedRaw = env.layout;
        lastApplied = env;
        if (env.rev > localRev) { localRev = env.rev; setSyncRev(localRev); }
        return;
    }

    applyingRemote = true;
    try {
        usePanesStore.getState().applyRemoteLayout(layout);
    } finally {
        applyingRemote = false;
    }
    lastAppliedRaw = env.layout;
    lastApplied = env;
    if (env.rev > localRev) { localRev = env.rev; setSyncRev(localRev); }
}

export function startLayoutSync(): void {
    if (started) return;
    started = true;

    deviceId = getDeviceId();
    localRev = getSyncRev();

    lastSyncedJson = canonicalLayoutJson(currentPersistedLayout());

    setLayoutPublishHook(onLayoutPersisted);

    const initial = storage.getState().settings.workspaceLayout ?? null;
    lastEnvelope = initial;
    if (initial) onIncomingEnvelope(initial);

    unsub = storage.subscribe((state) => {
        const env = state.settings.workspaceLayout ?? null;
        if (env === lastEnvelope) return;
        lastEnvelope = env;
        onIncomingEnvelope(env);
    });

    if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
        (globalThis as Record<string, unknown>).__sageLayoutSync = {
            deviceId: () => deviceId,
            localRev: () => localRev,
            envelope: () => storage.getState().settings.workspaceLayout ?? null,
            clearAccountLayout: () => {
                lastSyncedJson = 'null';
                lastAppliedRaw = null;
                lastApplied = null;
                sync.applySettings({ workspaceLayout: null });
                usePanesStore.getState().reset();
            },
        };
    }
}

export function stopLayoutSync(): void {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (unsub) { unsub(); unsub = null; }
    setLayoutPublishHook(null);
    started = false;
}

export function __resetLayoutSyncForTest(): void {
    stopLayoutSync();
    deviceId = '';
    localRev = 0;
    applyingRemote = false;
    lastSyncedJson = 'null';
    lastAppliedRaw = null;
    lastApplied = null;
    lastEnvelope = null;
}

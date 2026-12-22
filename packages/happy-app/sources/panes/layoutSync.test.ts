import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WorkspaceLayoutSync } from '@/sync/settings';

vi.mock('react-native-mmkv', () => {
    class MMKV {
        store = new Map<string, unknown>();
        getString(k: string) { return this.store.get(k) as string | undefined; }
        getNumber(k: string) { return this.store.get(k) as number | undefined; }
        getBoolean(k: string) { return this.store.get(k) as boolean | undefined; }
        set(k: string, v: unknown) { this.store.set(k, v); }
        delete(k: string) { this.store.delete(k); }
        contains(k: string) { return this.store.has(k); }
    }
    return { MMKV };
});

vi.mock('@/sync/ops', () => ({ sessionKill: vi.fn(async () => ({ success: true })) }));

const applySettings = vi.fn<(delta: { workspaceLayout?: WorkspaceLayoutSync }) => void>();
vi.mock('@/sync/sync', () => ({ sync: { applySettings: (d: unknown) => applySettings(d as { workspaceLayout?: WorkspaceLayoutSync }) } }));

let settingsState: { workspaceLayout: WorkspaceLayoutSync | null } = { workspaceLayout: null };
let subscriber: ((s: { settings: typeof settingsState }) => void) | null = null;
vi.mock('@/sync/storage', () => ({
    storage: {
        getState: () => ({ settings: settingsState }),
        subscribe: (fn: (s: { settings: typeof settingsState }) => void) => { subscriber = fn; return () => { subscriber = null; }; },
    },
}));

import { getDeviceId, setSyncRev } from './panePersistence';
import { canonicalLayoutJson } from './layoutReconcile';
import { usePanesStore } from './panesStore';
import { __resetLayoutSyncForTest, startLayoutSync } from './layoutSync';
import { collectLeaves } from './paneTree';
import type { PersistedLayout } from './panePersistence';

function deliver(env: WorkspaceLayoutSync | null): void {
    settingsState = { workspaceLayout: env };
    subscriber?.({ settings: settingsState });
}

function peerLayout(): PersistedLayout {
    return {
        tabs: [
            { id: 'tab-101', name: 'Peer A', nameByUser: true, focusedLeafId: 'pane-201', root: { type: 'split', id: 'split-301', direction: 'row', sizes: [0.5, 0.5], children: [{ type: 'leaf', id: 'pane-201', sessionId: 'peer-s1' }, { type: 'leaf', id: 'pane-202', sessionId: 'peer-s2' }] } },
            { id: 'tab-102', name: 'Peer B', nameByUser: true, focusedLeafId: 'pane-203', root: { type: 'leaf', id: 'pane-203', sessionId: 'peer-s3' } },
        ],
        activeTabId: 'tab-101',
        claimedSessionIds: [],
        expandedTabIds: [],
    };
}

const peerEnvelope = (rev: number, layout: PersistedLayout): WorkspaceLayoutSync =>
    ({ rev, deviceId: 'device-peer', ts: 1000 + rev, layout: canonicalLayoutJson(layout) });

beforeEach(() => {
    vi.useFakeTimers();
    applySettings.mockClear();
    settingsState = { workspaceLayout: null };
    subscriber = null;
    usePanesStore.getState().reset();
    __resetLayoutSyncForTest();
    setSyncRev(0);
    startLayoutSync();
});

afterEach(() => {
    __resetLayoutSyncForTest();
    vi.useRealTimers();
});

describe('layoutSync publish path', () => {
    it('publishes exactly once (debounced) when the local layout changes', () => {
        usePanesStore.getState().newTab('s1');
        expect(applySettings).not.toHaveBeenCalled();
        vi.advanceTimersByTime(500);

        expect(applySettings).toHaveBeenCalledTimes(1);
        const env = applySettings.mock.calls[0][0].workspaceLayout!;
        expect(env.rev).toBe(1);
        expect(env.deviceId).toBe(getDeviceId());
        expect(env.layout).toContain('s1');
    });

    it('coalesces a burst of commits into a single publish with one rev bump', () => {
        usePanesStore.getState().newTab('s1');
        usePanesStore.getState().split('row', 's2');
        usePanesStore.getState().newTab('s3');
        vi.advanceTimersByTime(500);
        expect(applySettings).toHaveBeenCalledTimes(1);
        expect(applySettings.mock.calls[0][0].workspaceLayout!.rev).toBe(1);
    });
});

describe('loop guard', () => {
    it('does not re-apply or re-publish our own write echoing back', () => {
        usePanesStore.getState().newTab('s1');
        vi.advanceTimersByTime(500);
        const ownEnv = applySettings.mock.calls[0][0].workspaceLayout!;
        const tabsBefore = usePanesStore.getState().tabs;
        applySettings.mockClear();

        deliver(ownEnv);
        vi.advanceTimersByTime(500);

        expect(applySettings).not.toHaveBeenCalled();
        expect(usePanesStore.getState().tabs).toBe(tabsBefore);
    });

    it('applies a peer layout WITHOUT re-publishing it (no ping-pong)', () => {
        const peer = peerLayout();
        deliver(peerEnvelope(5, peer));

        const tabs = usePanesStore.getState().tabs;
        expect(tabs.map((t) => t.id)).toEqual(['tab-101', 'tab-102']);
        expect(collectLeaves(tabs[0].root).map((l) => l.sessionId)).toEqual(['peer-s1', 'peer-s2']);
        expect(usePanesStore.getState().activeTabId).toBe('tab-101');

        vi.advanceTimersByTime(500);
        expect(applySettings).not.toHaveBeenCalled();
    });

    it('ignores the exact same peer envelope redelivered (rev stabilizes)', () => {
        const peer = peerLayout();
        deliver(peerEnvelope(5, peer));
        const tabsAfterApply = usePanesStore.getState().tabs;

        deliver(peerEnvelope(5, peer));
        vi.advanceTimersByTime(500);

        expect(applySettings).not.toHaveBeenCalled();
        expect(usePanesStore.getState().tabs).toBe(tabsAfterApply);
    });

    it('after applying a peer layout, a fresh LOCAL change publishes a higher rev', () => {
        deliver(peerEnvelope(7, peerLayout()));
        expect(applySettings).not.toHaveBeenCalled();

        usePanesStore.getState().split('row', 's-local');
        vi.advanceTimersByTime(500);

        expect(applySettings).toHaveBeenCalledTimes(1);
        expect(applySettings.mock.calls[0][0].workspaceLayout!.rev).toBeGreaterThan(7);
    });
});

describe('reconcile on apply', () => {
    it('keeps local focus when a peer sends the same geometry with different focus', () => {
        deliver(peerEnvelope(3, peerLayout()));
        usePanesStore.getState().focusLeaf('pane-202');
        expect(usePanesStore.getState().focusedLeafId).toBe('pane-202');
        applySettings.mockClear();

        const relabeled = { ...peerLayout(), tabs: peerLayout().tabs.map((t) => ({ ...t, focusedLeafId: t.id === 'tab-101' ? 'pane-201' : t.focusedLeafId })) };
        deliver(peerEnvelope(9, relabeled));

        expect(usePanesStore.getState().focusedLeafId).toBe('pane-202');
        expect(applySettings).not.toHaveBeenCalled();
    });
});

describe('ping-pong regression (the correctness heart)', () => {
    it('a remote apply during the debounce window does NOT cause a stale re-publish', () => {
        usePanesStore.getState().newTab('local-s');
        deliver(peerEnvelope(5, peerLayout()));
        vi.advanceTimersByTime(500);
        expect(applySettings).not.toHaveBeenCalled();
    });

    it('a local focus-only change after applying a peer layout does not publish', () => {
        deliver(peerEnvelope(5, peerLayout()));
        applySettings.mockClear();
        usePanesStore.getState().focusLeaf('pane-202');
        vi.advanceTimersByTime(500);
        expect(applySettings).not.toHaveBeenCalled();
    });

    it('but a real geometry change after applying a peer layout DOES publish once', () => {
        deliver(peerEnvelope(5, peerLayout()));
        applySettings.mockClear();
        usePanesStore.getState().split('row', 's-new');
        vi.advanceTimersByTime(500);
        expect(applySettings).toHaveBeenCalledTimes(1);
        expect(applySettings.mock.calls[0][0].workspaceLayout!.rev).toBeGreaterThan(5);
    });
});

describe('stale-envelope regression (tabs vanishing)', () => {
    function onlyFirstTab(): PersistedLayout {
        const full = peerLayout();
        return { ...full, tabs: [full.tabs[0]], activeTabId: full.tabs[0].id };
    }

    it('does not apply an envelope whose rev is LOWER than the one already applied', () => {
        deliver(peerEnvelope(9, peerLayout()));
        expect(usePanesStore.getState().tabs).toHaveLength(2);

        deliver({ ...peerEnvelope(4, onlyFirstTab()), deviceId: 'device-stale' });

        expect(usePanesStore.getState().tabs).toHaveLength(2);
    });

    it('keeps the rev floor when it rejects a stale envelope', () => {
        deliver(peerEnvelope(9, peerLayout()));
        deliver({ ...peerEnvelope(4, onlyFirstTab()), deviceId: 'device-stale' });
        applySettings.mockClear();
        usePanesStore.getState().split('row', 's-new');
        vi.advanceTimersByTime(500);
        expect(applySettings.mock.calls[0][0].workspaceLayout!.rev).toBeGreaterThan(9);
    });

    it('still applies a NEWER envelope (the fix must not freeze sync)', () => {
        deliver(peerEnvelope(4, onlyFirstTab()));
        expect(usePanesStore.getState().tabs).toHaveLength(1);
        deliver(peerEnvelope(9, peerLayout()));
        expect(usePanesStore.getState().tabs).toHaveLength(2);
    });
});

describe('publish guard against an unadopted newer envelope (guard #5)', () => {
    it('does not publish a local change over a newer envelope it could not parse', () => {
        deliver(peerEnvelope(9, peerLayout()));
        deliver({ rev: 12, deviceId: 'device-newer-build', ts: 5000, layout: 'not json at all' });
        applySettings.mockClear();

        usePanesStore.getState().split('row', 's-local');
        vi.advanceTimersByTime(500);

        expect(applySettings).not.toHaveBeenCalled();
        expect(collectLeaves(usePanesStore.getState().tabs[0].root).some((l) => l.sessionId === 's-local')).toBe(true);
    });

    it('publishes again once a newer envelope has actually been adopted', () => {
        deliver(peerEnvelope(9, peerLayout()));
        deliver({ rev: 12, deviceId: 'device-newer-build', ts: 5000, layout: 'not json at all' });
        usePanesStore.getState().split('row', 's-local');
        vi.advanceTimersByTime(500);
        expect(applySettings).not.toHaveBeenCalled();

        deliver(peerEnvelope(13, peerLayout()));
        usePanesStore.getState().split('row', 's-after');
        vi.advanceTimersByTime(500);
        expect(applySettings).toHaveBeenCalledTimes(1);
        expect(applySettings.mock.calls[0][0].workspaceLayout!.rev).toBeGreaterThan(13);
    });

    it('still publishes when the held envelope is OLDER than what we applied (a rejected stale peer)', () => {
        deliver(peerEnvelope(9, peerLayout()));
        deliver({ ...peerEnvelope(4, peerLayout()), deviceId: 'device-stale' });
        applySettings.mockClear();
        usePanesStore.getState().split('row', 's-local');
        vi.advanceTimersByTime(500);
        expect(applySettings).toHaveBeenCalledTimes(1);
    });
});

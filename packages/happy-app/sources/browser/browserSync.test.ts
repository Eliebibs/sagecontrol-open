import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ router: { navigate: vi.fn(), push: vi.fn(), replace: vi.fn() } }));
vi.mock('react-native', () => ({
    Dimensions: { get: vi.fn(() => ({ width: 1920, height: 1080, scale: 1, fontScale: 1 })) },
    Platform: { OS: 'web' },
}));

type Machines = Record<string, { id: string; daemonState: { browsers: unknown[] } }>;
const store: { sessions: Record<string, unknown>; machines: Machines; listeners: ((s: unknown) => void)[] } = {
    sessions: {}, machines: {}, listeners: [],
};
vi.mock('@/sync/storage', () => ({
    storage: {
        getState: () => ({ sessions: store.sessions, machines: store.machines }),
        subscribe: (listener: (s: unknown) => void) => { store.listeners.push(listener); },
    },
}));
vi.mock('@/panes/panePersistence', () => ({
    loadPaneLayout: () => null, savePaneLayout: () => {}, hasRunOnce: () => true, markRunOnce: () => {},
}));
const rpc = vi.hoisted(() => ({ browserBindRPC: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/sync/ops', () => ({ ...rpc, sessionKill: vi.fn(async () => ({ success: true })) }));

import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves, isBrowserLeaf } from '@/panes/paneTree';
import { __resetBrowserSyncForTest, startBrowserSync } from './browserSync';

function daemonSays(browsers: unknown[]) {
    store.machines = { host: { id: 'host', daemonState: { browsers } } };
    for (const listener of store.listeners) listener({ sessions: store.sessions, machines: store.machines });
}

const browserLeaves = (tabId: string) =>
    collectLeaves(usePanesStore.getState().tabs.find((t) => t.id === tabId)!.root).filter(isBrowserLeaf);

beforeEach(() => {
    store.sessions = {}; store.machines = {}; store.listeners = [];
    usePanesStore.getState().reset();
    __resetBrowserSyncForTest();
});

describe('browser sync', () => {
    it('a summon adds the pane to the agent tab without switching tab or focus', () => {
        const agentTab = usePanesStore.getState().newTab('agent');
        const myTab = usePanesStore.getState().newTab('mine');
        const before = usePanesStore.getState();
        const focusInAgentTab = before.tabs.find((t) => t.id === agentTab)!.focusedLeafId;
        daemonSays([{ tabId: agentTab, summonSeq: 1 }]);
        startBrowserSync();

        daemonSays([{ tabId: agentTab, summonSeq: 2 }]);

        const after = usePanesStore.getState();
        expect(browserLeaves(agentTab)).toHaveLength(1);
        expect(after.activeTabId).toBe(myTab);
        expect(after.tabs.find((t) => t.id === myTab)).toBe(before.tabs.find((t) => t.id === myTab));
        expect(after.tabs.find((t) => t.id === agentTab)!.focusedLeafId).toBe(focusInAgentTab);
    });

    it('never adds or removes a pane because of what another device did', () => {
        usePanesStore.getState().openSession('mine');
        const tabId = usePanesStore.getState().activeTabId!;
        usePanesStore.getState().addBrowserPane('host');
        startBrowserSync();
        const tabs = usePanesStore.getState().tabs;

        daemonSays([{ tabId, summonSeq: 0, paneOpen: false, paneSeq: 9 }]);

        expect(usePanesStore.getState().tabs).toBe(tabs);
    });
});

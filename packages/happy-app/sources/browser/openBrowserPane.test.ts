import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ router: { navigate: vi.fn(), push: vi.fn(), replace: vi.fn() } }));
vi.mock('react-native', () => ({
    Dimensions: { get: vi.fn(() => ({ width: 1920, height: 1080, scale: 1, fontScale: 1 })) },
    Platform: { OS: 'web' },
}));

const state: { sessions: Record<string, any>; machines: Record<string, any> } = {
    sessions: {},
    machines: {},
};
vi.mock('@/sync/storage', () => ({
    storage: { getState: () => ({ sessions: state.sessions, machines: state.machines }) },
}));
vi.mock('@/panes/panePersistence', () => ({
    loadPaneLayout: () => null, savePaneLayout: () => {}, hasRunOnce: () => true, markRunOnce: () => {},
}));
vi.mock('@/sync/ops', () => ({ sessionKill: vi.fn(async () => ({ success: true })) }));

import { localSettingsDefaults, localSettingsParse } from '@/sync/localSettings';
import { router } from 'expo-router';
import { Dimensions } from 'react-native';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves, isBrowserLeaf } from '@/panes/paneTree';
import { openBrowserPane, resolveBrowserPaneTarget } from './openBrowserPane';

function seedSession(id: string, machineId: string | null) {
    state.sessions[id] = { id, active: true, metadata: machineId ? { machineId } : {} };
}

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(Dimensions.get).mockReturnValue({ width: 1920, height: 1080, scale: 1, fontScale: 1 });
    state.sessions = {};
    state.machines = {};
    usePanesStore.getState().reset();
});

describe('command palette default', () => {
    it('is enabled out of the box — ⌘K is the keyboard door to Open Browser', () => {
        expect(localSettingsDefaults.commandPaletteEnabled).toBe(true);
    });

    it('stays enabled for a client that has never written local settings', () => {
        expect(localSettingsParse(undefined).commandPaletteEnabled).toBe(true);
        expect(localSettingsParse({}).commandPaletteEnabled).toBe(true);
    });

    it('overrides a value stored under the OLD default, exactly once', () => {
        const migrated = localSettingsParse({ commandPaletteEnabled: false });
        expect(migrated.commandPaletteEnabled).toBe(true);
        expect(migrated.commandPaletteDefaultMigrated).toBe(true);
    });

    it('honours an explicit opt-out made AFTER the migration', () => {
        const optedOut = localSettingsParse({
            commandPaletteEnabled: false,
            commandPaletteDefaultMigrated: true,
        });
        expect(optedOut.commandPaletteEnabled).toBe(false);
    });

    it('does not disturb anything else while migrating', () => {
        const settings = localSettingsParse({ commandPaletteEnabled: false, zenMode: true });
        expect(settings.zenMode).toBe(true);
        expect(settings.commandPaletteEnabled).toBe(true);
    });

    it('runs once and then leaves the choice alone across reloads', () => {
        const first = localSettingsParse({ commandPaletteEnabled: false });
        const afterUserTurnsItOff = { ...first, commandPaletteEnabled: false };
        expect(localSettingsParse(afterUserTurnsItOff).commandPaletteEnabled).toBe(false);
    });
});

describe('browser search default', () => {
    it('is Google out of the box', () => {
        expect(localSettingsDefaults.browserSearchEngine).toBe('google');
    });

    it('moves devices off the temporary DuckDuckGo default exactly once', () => {
        const migrated = localSettingsParse({ browserSearchEngine: 'duckduckgo' });
        expect(migrated.browserSearchEngine).toBe('google');
        expect(migrated.browserSearchEngineDefaultMigrated).toBe(true);
    });

    it('honours a search engine choice made after the migration', () => {
        const changedLater = localSettingsParse({
            browserSearchEngine: 'bing',
            browserSearchEngineDefaultMigrated: true,
        });
        expect(changedLater.browserSearchEngine).toBe('bing');
    });
});

describe('resolveBrowserPaneTarget', () => {
    it('refuses with no machine to host the browser', () => {
        const target = resolveBrowserPaneTarget();
        expect(target.ok).toBe(false);
        expect(target.ok === false && target.error).toMatch(/machine/i);
    });

    it('opens without requiring an agent when one host is online', () => {
        state.machines = { m1: { id: 'm1', activeAt: Date.now(), active: true } };
        const target = resolveBrowserPaneTarget();
        expect(target).toEqual({ ok: true, machineId: 'm1' });
        expect(openBrowserPane()).toEqual({ ok: true });
        const tab = usePanesStore.getState().tabs[0];
        expect(collectLeaves(tab.root).filter(isBrowserLeaf)).toHaveLength(1);
        expect(router.navigate).toHaveBeenCalledWith({ pathname: '/browser/[tabId]', params: { tabId: tab.id, machineId: 'm1' } });
    });

    it('resolves the machine from the focused pane’s session', () => {
        seedSession('s1', 'm1');
        usePanesStore.getState().openSession('s1');
        expect(resolveBrowserPaneTarget()).toEqual({ ok: true, machineId: 'm1' });
    });

    it('does not mutate the pane tree', () => {
        seedSession('s1', 'm1');
        usePanesStore.getState().openSession('s1');
        const before = usePanesStore.getState().tabs;
        resolveBrowserPaneTarget();
        expect(usePanesStore.getState().tabs).toBe(before);
    });
});

describe('openBrowserPane', () => {
    it('opens the actual browser screen on a phone even when an agent is present', () => {
        vi.mocked(Dimensions.get).mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
        seedSession('s1', 'm1');
        usePanesStore.getState().openSession('s1');

        expect(openBrowserPane()).toEqual({ ok: true });

        expect(router.navigate).toHaveBeenCalledWith({ pathname: '/browser/[tabId]', params: {
            tabId: usePanesStore.getState().activeTabId, machineId: 'm1',
        } });
        expect(router.push).not.toHaveBeenCalled();
    });

    it('adds a browser leaf to the active tab on the resolved machine', () => {
        seedSession('s1', 'm1');
        usePanesStore.getState().openSession('s1');

        expect(openBrowserPane()).toEqual({ ok: true });

        const store = usePanesStore.getState();
        const tab = store.tabs.find((t) => t.id === store.activeTabId)!;
        const browserLeaves = collectLeaves(tab.root).filter(isBrowserLeaf);
        expect(browserLeaves).toHaveLength(1);
        expect(browserLeaves[0]!.machineId).toBe('m1');
    });

    it('focuses the existing pane instead of stacking a second browser', () => {
        seedSession('s1', 'm1');
        usePanesStore.getState().openSession('s1');
        openBrowserPane();
        openBrowserPane();

        const store = usePanesStore.getState();
        const tab = store.tabs.find((t) => t.id === store.activeTabId)!;
        expect(collectLeaves(tab.root).filter(isBrowserLeaf)).toHaveLength(1);
    });

    it('surfaces the resolver’s refusal verbatim — the row and the palette say the same thing', () => {
        const refusal = resolveBrowserPaneTarget();
        const attempt = openBrowserPane();
        expect(attempt.ok).toBe(false);
        expect(attempt.error).toBe(refusal.ok === false ? refusal.error : undefined);
    });
});

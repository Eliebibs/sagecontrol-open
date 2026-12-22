import { beforeEach, describe, expect, it, vi } from 'vitest';

const saved: unknown[] = [];
vi.mock('./panePersistence', () => ({
    loadPaneLayout: () => null,
    savePaneLayout: (layout: unknown) => { saved.push(layout); },
}));

const mockSessionKill = vi.fn(async (_sessionId: string) => ({ success: true }));
vi.mock('@/sync/ops', () => ({
    sessionKill: (sessionId: string) => mockSessionKill(sessionId),
}));

vi.mock('@/sync/storage', () => ({
    storage: { getState: () => ({ sessions: {} }) },
}));

import { usePanesStore, tabMemberSessionIds } from './panesStore';

const store = () => usePanesStore.getState();

beforeEach(() => {
    store().reset();
    saved.length = 0;
});

describe('pruneSessions vs. a capped session map', () => {
    it('drops a tab whose session merely fell outside the newest-150 window', () => {
        store().syncRouteSession('recent-session');
        store().newTab('older-session');
        expect(store().tabs).toHaveLength(2);

        const capturedByServerWindow = new Set(['recent-session']);
        store().pruneSessions((id) => capturedByServerWindow.has(id));

        expect(store().tabs).toHaveLength(1);
        expect(tabMemberSessionIds(store().tabs).has('older-session')).toBe(false);
    });

    it('persists the reduced layout, so the loss survives a reload', () => {
        store().syncRouteSession('recent-session');
        store().newTab('older-session');
        saved.length = 0;

        store().pruneSessions((id) => id === 'recent-session');

        expect(saved.length).toBeGreaterThan(0);
        const last = saved[saved.length - 1] as { tabs: unknown[] };
        expect(last.tabs).toHaveLength(1);
    });

    it('keeps every tab when the map does contain the sessions', () => {
        store().syncRouteSession('a');
        store().newTab('b');

        store().pruneSessions((id) => id === 'a' || id === 'b');

        expect(store().tabs).toHaveLength(2);
    });

    it('a partially-loaded map still prunes — the empty-map guard does not cover it', () => {
        store().syncRouteSession('a');
        store().newTab('b');
        store().newTab('c');

        const partial: Record<string, unknown> = { a: {} };
        expect(Object.keys(partial).length).toBeGreaterThan(0);
        store().pruneSessions((id) => Boolean(partial[id]));

        expect(store().tabs).toHaveLength(1);
    });
});

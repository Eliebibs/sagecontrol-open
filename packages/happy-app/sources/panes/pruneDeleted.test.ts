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

const deletedSet = (...ids: string[]) => {
    const deleted = new Set(ids);
    return (id: string) => !deleted.has(id);
};

describe('pruneSessions driven by explicit deletions', () => {
    it('keeps a tab whose session is merely absent from the capped map', () => {
        store().syncRouteSession('recent-session');
        store().newTab('older-session');

        store().pruneSessions(deletedSet());

        expect(store().tabs).toHaveLength(2);
        expect(tabMemberSessionIds(store().tabs).has('older-session')).toBe(true);
    });

    it('still removes a pane for a genuinely deleted session', () => {
        store().syncRouteSession('alive');
        store().newTab('deleted-one');

        store().pruneSessions(deletedSet('deleted-one'));

        expect(store().tabs).toHaveLength(1);
        expect(tabMemberSessionIds(store().tabs).has('deleted-one')).toBe(false);
    });

    it('prunes only the deleted pane, leaving its tab-mates alone', () => {
        store().syncRouteSession('keep-me');
        store().split('row', 'delete-me');
        expect(tabMemberSessionIds(store().tabs).size).toBe(2);

        store().pruneSessions(deletedSet('delete-me'));

        const members = tabMemberSessionIds(store().tabs);
        expect(members.has('keep-me')).toBe(true);
        expect(members.has('delete-me')).toBe(false);
    });

    it('does not persist anything when nothing was deleted', () => {
        store().syncRouteSession('a');
        store().newTab('b');
        saved.length = 0;

        store().pruneSessions(deletedSet());

        expect(saved).toHaveLength(0);
    });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const saved: SavedLayout[] = [];
vi.mock('./panePersistence', () => ({
    loadPaneLayout: () => null,
    savePaneLayout: (layout: unknown) => { saved.push(layout as SavedLayout); },
}));

const mockSessionKill = vi.fn(async (_sessionId: string) => ({ success: true }));
vi.mock('@/sync/ops', () => ({
    sessionKill: (sessionId: string) => mockSessionKill(sessionId),
}));

const mockSessions: Record<string, { metadata?: { path?: string; homeDir?: string } }> = {};
vi.mock('@/sync/storage', () => ({
    storage: { getState: () => ({ sessions: mockSessions }) },
}));

import {
    persistCurrentLayout,
    tabIdForSession,
    tabLabel,
    tabMemberSessionIds,
    usePanesStore,
    routeTargetSessionId,
} from './panesStore';
import { collectLeaves, countLeaves, isLeaf, type PaneNode, type PaneSplit } from './paneTree';

interface SavedLayout {
    tabs: { id: string; focusedLeafId: string; root: PaneNode }[];
    activeTabId: string;
    claimedSessionIds: string[];
    expandedTabIds: string[];
}

const store = () => usePanesStore.getState();
const root = () => store().root!;
const asSplit = (node: PaneNode): PaneSplit => {
    if (isLeaf(node)) throw new Error('expected a split node');
    return node;
};
const sessionsOf = (node: PaneNode | null) => collectLeaves(node).map((l) => l.sessionId);
const tabById = (tabId: string) => store().tabs.find((t) => t.id === tabId)!;

beforeEach(() => {
    store().reset();
    mockSessionKill.mockClear();
    saved.length = 0;
    for (const key of Object.keys(mockSessions)) delete mockSessions[key];
});

describe('panesStore', () => {
    it('creates the first pane from the route session', () => {
        store().syncRouteSession('session-a');

        expect(isLeaf(root())).toBe(true);
        expect(collectLeaves(root())[0].sessionId).toBe('session-a');
        expect(store().focusedLeafId).toBe(collectLeaves(root())[0].id);
    });

    it('splits one pane into two along the requested axis', () => {
        store().syncRouteSession('session-a');
        store().split('row');

        const split = asSplit(root());
        expect(split.direction).toBe('row');
        expect(split.children).toHaveLength(2);
        expect(collectLeaves(root()).map((l) => l.sessionId)).toEqual(['session-a', 'session-a']);
        expect(store().focusedLeafId).toBe(collectLeaves(root())[1].id);
    });

    it('nests a split inside the focused pane without disturbing its sibling', () => {
        store().syncRouteSession('session-a');
        store().split('row');
        const [left, right] = collectLeaves(root());

        store().focusLeaf(right.id);
        store().split('column');

        const outer = asSplit(root());
        expect(outer.direction).toBe('row');
        expect(outer.children).toHaveLength(2);

        expect(outer.children[0]).toBe(left);
        expect(isLeaf(outer.children[0])).toBe(true);

        const inner = asSplit(outer.children[1]);
        expect(inner.direction).toBe('column');
        expect(inner.children).toHaveLength(2);
        expect(inner.children.every(isLeaf)).toBe(true);
        expect(countLeaves(root())).toBe(3);
    });

    it('nests even when the parent runs the same direction', () => {
        store().syncRouteSession('session-a');
        store().split('row');
        const [left] = collectLeaves(root());

        store().focusLeaf(left.id);
        store().split('row');

        const outer = asSplit(root());
        expect(outer.children).toHaveLength(2);
        expect(isLeaf(outer.children[0])).toBe(false);
        expect(asSplit(outer.children[0]).children).toHaveLength(2);
        expect(countLeaves(root())).toBe(3);
    });

    it('opens an unowned route session in its own tab, leaving the split intact', () => {
        store().syncRouteSession('session-a');
        store().split('row');
        store().syncRouteSession('session-b');

        expect(store().tabs).toHaveLength(2);
        expect(collectLeaves(store().tabs[0].root).map((l) => l.sessionId))
            .toEqual(['session-a', 'session-a']);
        expect(collectLeaves(store().tabs[1].root).map((l) => l.sessionId)).toEqual(['session-b']);
    });

    it('is a no-op when the focused pane already shows the route session', () => {
        store().syncRouteSession('session-a');
        const before = root();
        store().syncRouteSession('session-a');

        expect(root()).toBe(before);
    });

    it('collapses the parent split when a pane is closed', () => {
        store().syncRouteSession('session-a');
        store().split('row');
        store().adoptIntoFocusedPane('session-b');

        store().closeFocusedPane();

        expect(isLeaf(root())).toBe(true);
        expect(collectLeaves(root()).map((l) => l.sessionId)).toEqual(['session-a']);
        expect(store().focusedLeafId).toBe(collectLeaves(root())[0].id);
    });

    it('closing a nested pane leaves the outer layout intact', () => {
        store().syncRouteSession('session-a');
        store().split('row');
        const [left, right] = collectLeaves(root());
        store().focusLeaf(right.id);
        store().split('column');

        store().closeFocusedPane();

        const outer = asSplit(root());
        expect(outer.direction).toBe('row');
        expect(outer.children[0]).toBe(left);
        expect(isLeaf(outer.children[1])).toBe(true);
        expect(countLeaves(root())).toBe(2);
    });

    it('refuses to close the last pane', () => {
        store().syncRouteSession('session-a');
        store().closeFocusedPane();

        expect(countLeaves(root())).toBe(1);
    });

    it('keeps focus put when closing an unfocused pane', () => {
        store().syncRouteSession('session-a');
        store().split('row');
        const [first, second] = collectLeaves(root());
        store().focusLeaf(second.id);

        store().closeLeaf(first.id);

        expect(countLeaves(root())).toBe(1);
        expect(store().focusedLeafId).toBe(second.id);
    });

    it('hides a pane without dropping tab membership, then restores it to the same slot', () => {
        store().syncRouteSession('session-a');
        store().split('row', 'session-b');
        const before = root();
        const hiddenLeaf = collectLeaves(before)[1];

        store().hideLeaf(hiddenLeaf.id);

        expect(sessionsOf(root())).toEqual(['session-a']);
        expect(tabById(store().activeTabId!).hiddenLeaves.map((h) => h.leaf.sessionId)).toEqual(['session-b']);
        expect(tabMemberSessionIds(store().tabs)).toEqual(new Set(['session-a', 'session-b']));

        store().unhideLeaf(store().activeTabId!, hiddenLeaf.id);

        expect(root()).toEqual(before);
        expect(sessionsOf(root())).toEqual(['session-a', 'session-b']);
        expect(tabById(store().activeTabId!).hiddenLeaves).toHaveLength(0);
        expect(store().focusedLeafId).toBe(hiddenLeaf.id);
    });

    it('opening a hidden session unhides it instead of creating a duplicate tab', () => {
        store().syncRouteSession('session-a');
        store().split('row', 'session-b');
        const hiddenLeaf = collectLeaves(root())[1];
        store().hideLeaf(hiddenLeaf.id);

        store().openSession('session-b');

        expect(store().tabs).toHaveLength(1);
        expect(sessionsOf(root())).toEqual(['session-a', 'session-b']);
        expect(tabById(store().activeTabId!).hiddenLeaves).toHaveLength(0);
        expect(store().focusedLeafId).toBe(hiddenLeaf.id);
    });

    it('keeps a pane id stable when its session is replaced in place', () => {
        store().syncRouteSession('session-a');
        const originalId = collectLeaves(root())[0].id;
        store().adoptIntoFocusedPane('session-b');

        expect(collectLeaves(root())[0].id).toBe(originalId);
    });

    it('ignores a split before any pane exists', () => {
        store().split('row');
        expect(store().root).toBeNull();
    });
});

describe('layout persistence + resize wiring', () => {
    it('writes the layout on structural changes', () => {
        saved.length = 0;
        store().syncRouteSession('session-a');
        store().split('row');

        const last = saved[saved.length - 1] as { tabs: { focusedLeafId: string }[]; activeTabId: string } | null;
        expect(last).toBeTruthy();
        expect(last!.activeTabId).toBe(store().activeTabId);
        expect(last!.tabs[0].focusedLeafId).toBe(store().focusedLeafId);
    });

    it('does not write on every resize frame', () => {
        store().syncRouteSession('session-a');
        store().split('row');
        const splitId = (store().root as any).id;
        const base = store().beginResize(splitId)!;

        saved.length = 0;
        store().resize(splitId, 0, 0.05, base);
        store().resize(splitId, 0, 0.10, base);

        expect(saved).toHaveLength(0);
        expect((store().root as any).sizes[0]).toBeCloseTo(0.6);
    });

    it('clears the stored layout on reset', () => {
        store().syncRouteSession('session-a');
        saved.length = 0;
        store().reset();

        expect(saved[saved.length - 1]).toBeNull();
    });

    it('prunes panes whose session disappeared', () => {
        store().syncRouteSession('session-a');
        store().split('row');
        store().adoptIntoFocusedPane('session-b');

        store().pruneSessions((id) => id === 'session-a');

        expect(store().root && (store().root as any).type).toBe('leaf');
        expect(store().focusedLeafId).toBeTruthy();
    });
});

describe('tabs', () => {
    it('creates the first tab from the route', () => {
        store().syncRouteSession('s1');
        expect(store().tabs).toHaveLength(1);
        expect(store().activeTabId).toBe(store().tabs[0].id);
    });

    it('a split adds a pane to the CURRENT tab, never a new tab', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        expect(store().tabs).toHaveLength(1);
        expect(collectLeaves(store().root)).toHaveLength(2);
    });

    it('switching tabs restores that tab whole layout, not one pane', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        const first = store().activeTabId!;

        const second = store().newTab('s3');
        expect(collectLeaves(store().root).map((l) => l.sessionId)).toEqual(['s3']);

        store().switchTab(first);
        expect(store().activeTabId).toBe(first);
        expect(collectLeaves(store().root).map((l) => l.sessionId)).toEqual(['s1', 's2']);

        store().switchTab(second);
        expect(collectLeaves(store().root).map((l) => l.sessionId)).toEqual(['s3']);
    });

    it('the route retargets only the focused pane of the active tab', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        const other = store().newTab('s3');
        store().switchTab(other);
        store().syncRouteSession('s9');

        const first = store().tabs[0];
        expect(collectLeaves(first.root).map((l) => l.sessionId)).toEqual(['s1', 's2']);
        expect(collectLeaves(store().root).map((l) => l.sessionId)).toEqual(['s9']);
    });

    it('closing the last pane of a tab closes the tab', () => {
        store().syncRouteSession('s1');
        const second = store().newTab('s2');
        expect(store().tabs).toHaveLength(2);

        store().closeFocusedPane();
        expect(store().tabs).toHaveLength(1);
        expect(store().tabs.some((t) => t.id === second)).toBe(false);
    });

    it('never closes the last remaining tab', () => {
        store().syncRouteSession('s1');
        store().closeFocusedPane();
        expect(store().tabs).toHaveLength(1);
    });

    it('names an unnamed tab after its pane projects, not after any agent title', () => {
        mockSessions.s1 = { metadata: { path: '/Users/dev/repos/sageControl', homeDir: '/Users/dev' } };
        store().syncRouteSession('s1');

        expect(store().tabs[0].name).toBeNull();
        expect(tabLabel(store().tabs[0], 0)).toBe('sageControl');
    });

    it('lists every repo when one tab spans two', () => {
        mockSessions.s1 = { metadata: { path: '/Users/dev/repos/sageControl', homeDir: '/Users/dev' } };
        mockSessions.s2 = { metadata: { path: '/Users/dev/repos/acme', homeDir: '/Users/dev' } };
        store().syncRouteSession('s1');
        store().split('row', 's2');

        expect(tabLabel(store().tabs[0], 0)).toBe('sageControl · acme');
    });

    it('falls back to the index while a pane has no project yet', () => {
        store().syncRouteSession('s-unknown');
        expect(tabLabel(store().tabs[0], 0)).toBe('Tab 1');
    });

    it('reports every tab member so the sidebar can hide them all', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        store().newTab('s3');

        const members = tabMemberSessionIds(store().tabs);
        expect([...members].sort()).toEqual(['s1', 's2', 's3']);
    });
});

describe('tab expansion (sidebar folders)', () => {
    it('leaves inactive tabs collapsed by default, active always expanded', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        const second = store().newTab('s2');

        expect(store().activeTabId).toBe(second);
        expect(store().expandedTabIds).toEqual([]);
        expect(store().expandedTabIds).not.toContain(second);
        void first;
    });

    it('toggles an inactive tab open, then shut', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        store().newTab('s2');

        store().toggleTabExpanded(first);
        expect(store().expandedTabIds).toEqual([first]);

        store().toggleTabExpanded(first);
        expect(store().expandedTabIds).toEqual([]);
    });

    it('never collapses the active tab', () => {
        store().syncRouteSession('s1');
        const active = store().activeTabId!;

        store().toggleTabExpanded(active);

        expect(store().expandedTabIds).toEqual([]);
    });

    it('ignores an unknown tab id', () => {
        store().syncRouteSession('s1');
        store().toggleTabExpanded('no-such-tab');
        expect(store().expandedTabIds).toEqual([]);
    });

    it('persists expansion state alongside the tabs', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        store().newTab('s2');

        saved.length = 0;
        store().toggleTabExpanded(first);

        expect(saved[saved.length - 1]!.expandedTabIds).toEqual([first]);
    });

    it('drops expansion state on reset', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        store().newTab('s2');
        store().toggleTabExpanded(first);

        store().reset();

        expect(store().expandedTabIds).toEqual([]);
    });
});

describe('highlightPane (transient targeting flash)', () => {
    it('sets the highlight for the given pane, then self-clears after the ttl', () => {
        vi.useFakeTimers();
        try {
            store().syncRouteSession('s1');
            const tabId = store().activeTabId!;
            const leafId = collectLeaves(store().root)[0].id;

            store().highlightPane(tabId, leafId, 100);
            expect(store().highlightedPane).toMatchObject({ tabId, leafId });

            vi.advanceTimersByTime(80);
            expect(store().highlightedPane).not.toBeNull();

            vi.advanceTimersByTime(60);
            expect(store().highlightedPane).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it('a newer highlight is not cancelled by an older one expiring', () => {
        vi.useFakeTimers();
        try {
            store().syncRouteSession('s1');
            store().split('row', 's2');
            const tabId = store().activeTabId!;
            const [a, b] = collectLeaves(store().root);

            store().highlightPane(tabId, a.id, 100);
            vi.advanceTimersByTime(60);
            store().highlightPane(tabId, b.id, 100);

            vi.advanceTimersByTime(60);
            expect(store().highlightedPane).toMatchObject({ leafId: b.id });

            vi.advanceTimersByTime(80);
            expect(store().highlightedPane).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it('reset clears any active highlight', () => {
        store().syncRouteSession('s1');
        const tabId = store().activeTabId!;
        const leafId = collectLeaves(store().root)[0].id;
        store().highlightPane(tabId, leafId, 5000);

        store().reset();

        expect(store().highlightedPane).toBeNull();
    });
});

describe('renameTab renames only the tab', () => {
    it('sets the tab name and leaves its panes/sessions untouched', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        const before = sessionsOf(store().root);

        store().renameTab(store().activeTabId!, 'Deploy');

        expect(store().tabs[0].name).toBe('Deploy');
        expect(sessionsOf(store().root)).toEqual(before);
        expect(store().tabs[0].nameByUser).toBe(true);
    });

    it('a chosen name outranks the project label', () => {
        mockSessions.s1 = { metadata: { path: '/Users/dev/repos/sageControl', homeDir: '/Users/dev' } };
        store().syncRouteSession('s1');
        store().renameTab(store().activeTabId!, 'Deploy');

        expect(tabLabel(store().tabs[0], 0)).toBe('Deploy');
    });

    it('an empty rename hands the tab back to its project label', () => {
        mockSessions.s1 = { metadata: { path: '/Users/dev/repos/sageControl', homeDir: '/Users/dev' } };
        store().syncRouteSession('s1');
        store().renameTab(store().activeTabId!, 'Deploy');

        store().renameTab(store().activeTabId!, '   ');

        expect(store().tabs[0].name).toBeNull();
        expect(store().tabs[0].nameByUser).toBe(false);
        expect(tabLabel(store().tabs[0], 0)).toBe('sageControl');
    });

    it('can rename an inactive tab without switching to it', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        const second = store().newTab('s2');

        store().renameTab(first, 'Background');

        expect(store().tabs.find((t) => t.id === first)!.name).toBe('Background');
        expect(store().activeTabId).toBe(second);
    });
});

describe('openSession — the one selection entry point', () => {
    it('switches to the tab that already owns the session', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        const second = store().newTab('s2');

        store().openSession('s1');

        expect(store().activeTabId).toBe(first);
        expect(sessionsOf(store().root)).toEqual(['s1']);
        expect(sessionsOf(tabById(second).root)).toEqual(['s2']);
    });

    it('focuses the pane holding the session, not whatever the tab last focused', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        const [firstPane] = collectLeaves(store().root);
        const other = store().newTab('s3');
        expect(store().activeTabId).toBe(other);

        store().openSession('s1');

        expect(store().focusedLeafId).toBe(firstPane.id);
    });

    it('opens a session no tab owns in a new tab, leaving existing tabs alone', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        const first = store().activeTabId!;

        store().openSession('s3');

        expect(store().tabs).toHaveLength(2);
        expect(sessionsOf(store().root)).toEqual(['s3']);
        expect(sessionsOf(tabById(first).root)).toEqual(['s1', 's2']);
    });

    it('is a no-op when the session is already the focused pane of the active tab', () => {
        store().syncRouteSession('s1');
        const before = store().tabs;

        store().openSession('s1');

        expect(store().tabs).toBe(before);
    });

    it('tabIdForSession answers which tab owns a session', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        const second = store().newTab('s2');

        expect(tabIdForSession('s1')).toBe(first);
        expect(tabIdForSession('s2')).toBe(second);
        expect(tabIdForSession('nope')).toBeNull();
    });
});

describe('a stale route is not destructive', () => {
    it('switches to the owning tab instead of filling the active one', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        const second = store().newTab('s2');
        store().switchTab(second);

        store().syncRouteSession('s1');

        expect(store().activeTabId).toBe(first);
        expect(sessionsOf(tabById(second).root)).toEqual(['s2']);
        expect([...tabMemberSessionIds(store().tabs)].sort()).toEqual(['s1', 's2']);
    });

    it('opens a session no tab owns in a new tab rather than displacing a pane', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        store().syncRouteSession('s3');

        expect(sessionsOf(store().tabs[0].root)).toEqual(['s1', 's2']);
        expect(sessionsOf(store().tabs[1].root)).toEqual(['s3']);
        expect(store().tabs).toHaveLength(2);
    });
});

describe('moveTab', () => {
    function threeTabs() {
        store().syncRouteSession('s1');
        store().newTab('s2');
        store().newTab('s3');
        return store().tabs.map((t) => t.id);
    }
    const order = () => store().tabs.map((t) => sessionsOf(t.root)[0]);

    it('moves a tab down, shifting the ones it passes up', () => {
        const [first] = threeTabs();

        store().moveTab(first, 2);

        expect(order()).toEqual(['s2', 's3', 's1']);
    });

    it('moves a tab up', () => {
        const ids = threeTabs();

        store().moveTab(ids[2], 0);

        expect(order()).toEqual(['s3', 's1', 's2']);
    });

    it('clamps a drop past either end instead of dropping the tab', () => {
        const ids = threeTabs();

        store().moveTab(ids[0], 99);
        expect(order()).toEqual(['s2', 's3', 's1']);

        store().moveTab(ids[0], -4);
        expect(order()).toEqual(['s1', 's2', 's3']);
    });

    it('keeps the active tab active — reorder changes position, not selection', () => {
        const ids = threeTabs();
        store().switchTab(ids[0]);

        store().moveTab(ids[0], 2);

        expect(store().activeTabId).toBe(ids[0]);
        expect(sessionsOf(store().root)).toEqual(['s1']);
    });

    it('persists the new order', () => {
        const [first] = threeTabs();
        saved.length = 0;

        store().moveTab(first, 1);

        const last = saved[saved.length - 1];
        expect(last.tabs.map((t) => t.id)).toEqual(store().tabs.map((t) => t.id));
    });

    it('writes nothing when the tab does not actually move', () => {
        const [first] = threeTabs();
        saved.length = 0;

        store().moveTab(first, 0);
        store().moveTab('tab-does-not-exist', 2);

        expect(saved).toHaveLength(0);
        expect(order()).toEqual(['s1', 's2', 's3']);
    });

    it('leaves every tab whole — reorder moves tabs, never their panes', () => {
        store().syncRouteSession('s1');
        const second = store().newTab('s2');
        store().split('row', 's3');

        store().moveTab(second, 0);

        expect(store().tabs.map((t) => sessionsOf(t.root))).toEqual([['s2', 's3'], ['s1']]);
    });
});

describe('closing a tab stops its agents', () => {
    it('claims every session before it leaves the tree, then kills it', () => {
        store().syncRouteSession('s1');
        const second = store().newTab('s2');
        store().split('row', 's3');
        saved.length = 0;

        store().closeTab(second);

        expect(mockSessionKill.mock.calls.map((c) => c[0]).sort()).toEqual(['s2', 's3']);
        expect([...store().claimedSessionIds].sort()).toEqual(['s2', 's3']);
        expect([...tabMemberSessionIds(store().tabs)]).toEqual(['s1']);

        const claimedWhileStillOpen = saved.find((layout) =>
            layout?.tabs.some((t) => t.id === second) && layout.claimedSessionIds.includes('s2'));
        expect(claimedWhileStillOpen).toBeTruthy();
    });

    it('spares a session another tab still shows, and drops the redundant claim', () => {
        store().syncRouteSession('s1');
        const second = store().newTab('s1');

        store().closeTab(second);

        expect(mockSessionKill).not.toHaveBeenCalled();
        expect(store().claimedSessionIds).toEqual([]);
        expect([...tabMemberSessionIds(store().tabs)]).toEqual(['s1']);
    });

    it('kills nothing when the close is refused', () => {
        store().syncRouteSession('s1');

        store().closeTab(store().activeTabId!);

        expect(mockSessionKill).not.toHaveBeenCalled();
        expect(store().tabs).toHaveLength(1);
    });

    it('closing the last pane of a tab kills that tab session too', () => {
        store().syncRouteSession('s1');
        const second = store().newTab('s2');

        store().closeFocusedPane();

        expect(store().tabs.some((t) => t.id === second)).toBe(false);
        expect(mockSessionKill.mock.calls.map((c) => c[0])).toEqual(['s2']);
    });
});

describe('closing a pane stops its agent', () => {
    it('claims and kills the pane session', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');

        store().closeLeafAndStopSession(store().focusedLeafId!);

        expect(sessionsOf(store().root)).toEqual(['s1']);
        expect(mockSessionKill.mock.calls.map((c) => c[0])).toEqual(['s2']);
        expect(store().claimedSessionIds).toEqual(['s2']);
    });

    it('spares a session another pane still shows', () => {
        store().syncRouteSession('s1');
        store().split('row');

        store().closeLeafAndStopSession(store().focusedLeafId!);

        expect(mockSessionKill).not.toHaveBeenCalled();
        expect(store().claimedSessionIds).toEqual([]);
    });

    it('refuses to strand the last pane of a tab', () => {
        store().syncRouteSession('s1');
        store().newTab('s2');

        store().closeLeafAndStopSession(store().focusedLeafId!);

        expect(mockSessionKill).not.toHaveBeenCalled();
        expect(store().tabs).toHaveLength(2);
    });
});

describe('claims survive a reload', () => {
    it('persists claimed sessions alongside the tabs', () => {
        store().syncRouteSession('s1');
        store().claimSession('spawning');

        expect(saved[saved.length - 1]!.claimedSessionIds).toEqual(['spawning']);
    });

    it('drops a claim once the tree adopts the session', () => {
        store().syncRouteSession('s1');
        store().claimSession('s2');
        store().split('row', 's2');

        expect(store().claimedSessionIds).toEqual([]);
        expect(saved[saved.length - 1]!.claimedSessionIds).toEqual([]);
    });

    it('prunes claims for sessions storage no longer has', () => {
        store().syncRouteSession('s1');
        store().claimSession('deleted-elsewhere');

        store().pruneSessions((id) => id === 's1');

        expect(store().claimedSessionIds).toEqual([]);
    });
});

describe('resize touches nothing but the mirror', () => {
    const splitTwo = () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        const splitId = asSplit(root()).id;
        return { splitId, base: store().beginResize(splitId)! };
    };

    it('leaves tabs[] identical, so no s.tabs subscriber re-renders', () => {
        const { splitId, base } = splitTwo();
        const before = store().tabs;

        let tabsChanged = 0;
        const unsubscribe = usePanesStore.subscribe((state, previous) => {
            if (state.tabs !== previous.tabs) tabsChanged += 1;
        });
        store().resize(splitId, 0, 0.05, base);
        store().resize(splitId, 0, 0.10, base);
        unsubscribe();

        expect(tabsChanged).toBe(0);
        expect(store().tabs).toBe(before);
        expect(asSplit(root()).sizes[0]).toBeCloseTo(0.6);
    });

    it('folds the drag back into the tab on persist', () => {
        const { splitId, base } = splitTwo();
        store().resize(splitId, 0, 0.05, base);

        persistCurrentLayout();

        expect(store().tabs[0].root).toBe(store().root);
        expect(asSplit(saved[saved.length - 1]!.tabs[0].root).sizes[0]).toBeCloseTo(0.55);
    });

    it('keeps the drag when the next structural change lands before a persist', () => {
        const { splitId, base } = splitTwo();
        store().resize(splitId, 0, 0.05, base);

        store().focusLeaf(collectLeaves(root())[0].id);

        expect(asSplit(root()).sizes[0]).toBeCloseTo(0.55);
        expect(store().tabs[0].root).toBe(store().root);
    });
});

describe('a route can never evict what a tab is showing', () => {
    it('opens an unowned session in its OWN tab instead of overwriting the active pane', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;

        store().syncRouteSession('stale');

        expect(store().tabs).toHaveLength(2);
        const original = store().tabs.find((t) => t.id === first)!;
        expect(collectLeaves(original.root).map((l) => l.sessionId)).toEqual(['s1']);
    });

    it('never displaces a session in a split', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        store().syncRouteSession('unowned');

        const withSplit = store().tabs[0];
        expect(collectLeaves(withSplit.root).map((l) => l.sessionId)).toEqual(['s1', 's2']);
    });

    it('still switches to the owning tab when one exists', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        store().newTab('s2');
        expect(store().activeTabId).not.toBe(first);

        store().syncRouteSession('s1');
        expect(store().activeTabId).toBe(first);
        expect(store().tabs).toHaveLength(2);
    });

    it('adoptIntoFocusedPane replaces in place and releases the spawn claim', () => {
        store().syncRouteSession('s1');
        store().claimSession('s2');

        store().adoptIntoFocusedPane('s2');

        expect(store().tabs).toHaveLength(1);
        expect(collectLeaves(store().root).map((l) => l.sessionId)).toEqual(['s2']);
        expect(store().claimedSessionIds).not.toContain('s2');
    });

    it('routeTargetSessionId follows the focused pane so the URL can mirror it', () => {
        store().syncRouteSession('s1');
        store().split('row', 's2');
        expect(routeTargetSessionId()).toBe('s2');

        const [first] = collectLeaves(store().root);
        store().focusLeaf(first.id);
        expect(routeTargetSessionId()).toBe('s1');
    });

    it('routeTargetSessionId follows a tab switch, so closing a tab cannot strand the URL', () => {
        store().syncRouteSession('s1');
        const first = store().activeTabId!;
        const second = store().newTab('s2');
        expect(routeTargetSessionId()).toBe('s2');

        store().closeTab(second);
        expect(store().activeTabId).toBe(first);
        expect(routeTargetSessionId()).toBe('s1');
    });
});

describe('optimistic split (splitPending / resolve / fail / restart)', () => {
    const CTX = { machineId: 'm1', directory: '/proj', agent: 'claude' };
    const pendingLeaf = () => collectLeaves(store().root).find((l) => l.pending);

    it('splitPending adds a placeholder pane instantly and focuses it', () => {
        store().syncRouteSession('s1');
        const leafId = store().splitPending('row', CTX);

        expect(leafId).toBeTruthy();
        expect(countLeaves(store().root)).toBe(2);
        const leaf = pendingLeaf()!;
        expect(leaf.id).toBe(leafId);
        expect(leaf.sessionId).toBe('');
        expect(leaf.pending).toMatchObject({ state: 'spawning', machineId: 'm1', directory: '/proj' });
        expect(store().focusedLeafId).toBe(leafId);
    });

    it('routeTargetSessionId skips a focused pending pane (never routes to an empty id)', () => {
        store().syncRouteSession('s1');
        store().splitPending('row', CTX);
        expect(routeTargetSessionId()).toBe('s1');
    });

    it('resolvePendingPane fills the pane, clears pending, and releases the claim', () => {
        store().syncRouteSession('s1');
        const leafId = store().splitPending('row', CTX)!;
        store().claimSession('real');

        const landed = store().resolvePendingPane(leafId, 'real');
        expect(landed).toBe(true);

        const leaf = collectLeaves(store().root).find((l) => l.id === leafId)!;
        expect(leaf.sessionId).toBe('real');
        expect(leaf.pending).toBeUndefined();
        expect(store().claimedSessionIds).not.toContain('real');
    });

    it('resolvePendingPane returns false when the pane was closed mid-spawn', () => {
        store().syncRouteSession('s1');
        const leafId = store().splitPending('row', CTX)!;
        store().closeLeafAndStopSession(leafId);

        expect(store().resolvePendingPane(leafId, 'real')).toBe(false);
        expect(countLeaves(store().root)).toBe(1);
        expect(sessionsOf(store().root)).toEqual(['s1']);
    });

    it('resolvePendingPane finds the pane even after the user switched tabs', () => {
        store().syncRouteSession('s1');
        const leafId = store().splitPending('row', CTX)!;
        store().newTab('s2');
        expect(store().root && collectLeaves(store().root).some((l) => l.id === leafId)).toBe(false);

        expect(store().resolvePendingPane(leafId, 'real')).toBe(true);
        const owner = store().tabs.find((t) => collectLeaves(t.root).some((l) => l.id === leafId))!;
        expect(collectLeaves(owner.root).find((l) => l.id === leafId)!.sessionId).toBe('real');
    });

    it('failPendingPane flips to an error state, keeping the spawn context for retry', () => {
        store().syncRouteSession('s1');
        const leafId = store().splitPending('row', CTX)!;

        store().failPendingPane(leafId, 'daemon offline');
        const leaf = pendingLeaf()!;
        expect(leaf.pending).toMatchObject({ state: 'error', message: 'daemon offline', directory: '/proj' });
        expect(countLeaves(store().root)).toBe(2);
    });

    it('restartPendingPane re-arms an errored pane back to connecting', () => {
        store().syncRouteSession('s1');
        const leafId = store().splitPending('row', CTX)!;
        store().failPendingPane(leafId, 'boom');

        store().restartPendingPane(leafId);
        expect(pendingLeaf()!.pending).toMatchObject({ state: 'spawning', message: undefined });
    });

    it('a pending pane is stripped from the persisted layout', () => {
        store().syncRouteSession('s1');
        store().splitPending('row', CTX);

        const layout = saved[saved.length - 1]!;
        expect(collectLeaves(layout.tabs[0].root as PaneNode).map((l) => l.sessionId)).toEqual(['s1']);
    });

    it('splitPending returns null when there is no pane to split from', () => {
        expect(store().splitPending('row', CTX)).toBeNull();
    });
});

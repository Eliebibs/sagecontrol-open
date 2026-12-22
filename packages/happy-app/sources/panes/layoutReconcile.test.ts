import { describe, expect, it, vi } from 'vitest';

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

import { canonicalLayoutJson, compareEnvelopes, dropStalePendingLayout, reconcileLayout } from './layoutReconcile';
import { parsePersistedLayout, type PersistedLayout, type PersistedTab } from './panePersistence';
import { collectLeaves, type PaneLeaf, type PaneNode, type PaneSplit } from './paneTree';

const leaf = (id: string, sessionId: string, pending?: PaneLeaf['pending']): PaneLeaf =>
    pending ? { type: 'leaf', id, sessionId, pending } : { type: 'leaf', id, sessionId };

const split = (id: string, children: PaneNode[]): PaneSplit =>
    ({ type: 'split', id, direction: 'row', children, sizes: children.map(() => 1 / children.length) });

const tab = (id: string, root: PaneNode, focusedLeafId: string | null, name: string | null = null): PersistedTab =>
    ({ id, name, nameByUser: name !== null, root, focusedLeafId });

const layout = (tabs: PersistedTab[], activeTabId: string): PersistedLayout =>
    ({ tabs, activeTabId, claimedSessionIds: [], expandedTabIds: [] });

const focusMap = (entries: [string, string | null][]) => new Map(entries);

describe('reconcileLayout', () => {
    it('keeps the local focus when that leaf still exists in the incoming tree', () => {
        const incoming = layout([tab('tab-1', split('split-1', [leaf('pane-1', 's1'), leaf('pane-2', 's2')]), 'pane-1')], 'tab-1');
        const { tabs } = reconcileLayout(incoming, {
            activeTabId: 'tab-1',
            focusByTab: focusMap([['tab-1', 'pane-2']]),
        });
        expect(tabs[0].focusedLeafId).toBe('pane-2');
    });

    it('falls back to the incoming focus when the local focus leaf is gone', () => {
        const incoming = layout([tab('tab-1', split('split-1', [leaf('pane-1', 's1'), leaf('pane-2', 's2')]), 'pane-2')], 'tab-1');
        const { tabs } = reconcileLayout(incoming, {
            activeTabId: 'tab-1',
            focusByTab: focusMap([['tab-1', 'pane-99']]),
        });
        expect(tabs[0].focusedLeafId).toBe('pane-2');
    });

    it('falls back to the first leaf when neither local nor incoming focus is valid', () => {
        const incoming = layout([tab('tab-1', split('split-1', [leaf('pane-1', 's1'), leaf('pane-2', 's2')]), 'pane-77')], 'tab-1');
        const { tabs } = reconcileLayout(incoming, {
            activeTabId: 'tab-1',
            focusByTab: focusMap([['tab-1', 'pane-88']]),
        });
        expect(tabs[0].focusedLeafId).toBe('pane-1');
    });

    it('keeps the local active tab when it still exists remotely', () => {
        const incoming = layout([
            tab('tab-1', leaf('pane-1', 's1'), 'pane-1'),
            tab('tab-2', leaf('pane-2', 's2'), 'pane-2'),
        ], 'tab-1');
        const { activeTabId } = reconcileLayout(incoming, {
            activeTabId: 'tab-2',
            focusByTab: focusMap([]),
        });
        expect(activeTabId).toBe('tab-2');
    });

    it('adopts the incoming active tab when the local one is gone', () => {
        const incoming = layout([
            tab('tab-1', leaf('pane-1', 's1'), 'pane-1'),
            tab('tab-2', leaf('pane-2', 's2'), 'pane-2'),
        ], 'tab-2');
        const { activeTabId } = reconcileLayout(incoming, {
            activeTabId: 'tab-9',
            focusByTab: focusMap([]),
        });
        expect(activeTabId).toBe('tab-2');
    });

    it('preserves incoming geometry (tab count, trees, names) wholesale', () => {
        const incoming = layout([
            tab('tab-1', split('split-1', [leaf('pane-1', 's1'), leaf('pane-2', 's2')]), 'pane-1', 'Build'),
            tab('tab-2', leaf('pane-3', 's3'), 'pane-3'),
        ], 'tab-1');
        const { tabs } = reconcileLayout(incoming, { activeTabId: 'tab-1', focusByTab: focusMap([]) });
        expect(tabs).toHaveLength(2);
        expect(tabs[0].name).toBe('Build');
        expect((tabs[0].root as PaneSplit).children).toHaveLength(2);
    });
});

describe('reconcileLayout: hiddenLeaves from a peer that omits the field', () => {
    const hiddenPane = (leafId: string, sessionId: string) => ({
        leaf: leaf(leafId, sessionId),
        restoreRoot: leaf(leafId, sessionId) as PaneNode,
        visibleRoot: null,
        hiddenAt: 123,
    });

    it('keeps local hidden panes when the incoming tab omits the key entirely', () => {
        const incoming = parsePersistedLayout({
            tabs: [{ id: 'tab-1', name: null, nameByUser: false, root: leaf('pane-1', 's1'), focusedLeafId: 'pane-1' }],
            activeTabId: 'tab-1',
        })!;
        expect(incoming.tabs[0].hiddenLeaves).toBeUndefined();

        const { tabs } = reconcileLayout(incoming, {
            activeTabId: 'tab-1',
            focusByTab: focusMap([]),
            hiddenByTab: new Map([['tab-1', [hiddenPane('pane-9', 's9')]]]),
        });
        expect(tabs[0].hiddenLeaves).toHaveLength(1);
        expect(tabs[0].hiddenLeaves![0].leaf.sessionId).toBe('s9');
    });

    it('honours an explicit empty array — unhiding on another device still propagates', () => {
        const incoming = parsePersistedLayout({
            tabs: [{ id: 'tab-1', name: null, nameByUser: false, root: leaf('pane-1', 's1'), focusedLeafId: 'pane-1', hiddenLeaves: [] }],
            activeTabId: 'tab-1',
        })!;
        expect(incoming.tabs[0].hiddenLeaves).toEqual([]);

        const { tabs } = reconcileLayout(incoming, {
            activeTabId: 'tab-1',
            focusByTab: focusMap([]),
            hiddenByTab: new Map([['tab-1', [hiddenPane('pane-9', 's9')]]]),
        });
        expect(tabs[0].hiddenLeaves).toEqual([]);
    });

    it('does not resurrect a hidden pane the incoming tree already shows', () => {
        const incoming = parsePersistedLayout({
            tabs: [{
                id: 'tab-1', name: null, nameByUser: false,
                root: split('split-1', [leaf('pane-1', 's1'), leaf('pane-9', 's9')]),
                focusedLeafId: 'pane-1',
            }],
            activeTabId: 'tab-1',
        })!;
        const { tabs } = reconcileLayout(incoming, {
            activeTabId: 'tab-1',
            focusByTab: focusMap([]),
            hiddenByTab: new Map([['tab-1', [hiddenPane('pane-9', 's9')]]]),
        });
        expect(tabs[0].hiddenLeaves).toEqual([]);
    });

    it('always yields a concrete array, so the store never commits undefined', () => {
        const incoming = parsePersistedLayout({
            tabs: [{ id: 'tab-new', name: null, nameByUser: false, root: leaf('pane-1', 's1'), focusedLeafId: 'pane-1' }],
            activeTabId: 'tab-new',
        })!;
        const { tabs } = reconcileLayout(incoming, {
            activeTabId: null,
            focusByTab: focusMap([]),
            hiddenByTab: new Map(),
        });
        expect(tabs[0].hiddenLeaves).toEqual([]);
    });
});

describe('parsePersistedLayout: absent vs empty hiddenLeaves', () => {
    const base = { id: 'tab-1', name: null, nameByUser: false, root: leaf('pane-1', 's1'), focusedLeafId: 'pane-1' };

    it('leaves hiddenLeaves undefined when the key is absent', () => {
        const parsed = parsePersistedLayout({ tabs: [base], activeTabId: 'tab-1' })!;
        expect('hiddenLeaves' in parsed.tabs[0]).toBe(false);
    });

    it('parses an explicit empty array as empty, not absent', () => {
        const parsed = parsePersistedLayout({ tabs: [{ ...base, hiddenLeaves: [] }], activeTabId: 'tab-1' })!;
        expect(parsed.tabs[0].hiddenLeaves).toEqual([]);
    });

    it('still rejects a malformed value as empty rather than absent', () => {
        const parsed = parsePersistedLayout({ tabs: [{ ...base, hiddenLeaves: 'nope' }], activeTabId: 'tab-1' })!;
        expect(parsed.tabs[0].hiddenLeaves).toEqual([]);
    });
});

describe('canonicalLayoutJson', () => {
    it('is stable regardless of object key order', () => {
        const a: PersistedLayout = {
            tabs: [tab('tab-1', leaf('pane-1', 's1'), 'pane-1', 'A')],
            activeTabId: 'tab-1',
            claimedSessionIds: [],
            expandedTabIds: [],
        };
        const b: PersistedLayout = {
            expandedTabIds: [],
            activeTabId: 'tab-1',
            claimedSessionIds: [],
            tabs: [{ focusedLeafId: 'pane-1', nameByUser: true, name: 'A', root: leaf('pane-1', 's1'), id: 'tab-1' }],
        } as PersistedLayout;
        expect(canonicalLayoutJson(a)).toBe(canonicalLayoutJson(b));
    });

    it('excludes pending state so a placeholder pane never changes the signature', () => {
        const withPending = layout([tab('tab-1', leaf('pane-1', 's1', { state: 'spawning', machineId: 'm', directory: '/d' }), 'pane-1')], 'tab-1');
        const without = layout([tab('tab-1', leaf('pane-1', 's1'), 'pane-1')], 'tab-1');
        expect(canonicalLayoutJson(withPending)).toBe(canonicalLayoutJson(without));
    });

    it('serializes null layout distinctly', () => {
        expect(canonicalLayoutJson(null)).toBe('null');
        expect(canonicalLayoutJson(layout([tab('tab-1', leaf('pane-1', 's1'), 'pane-1')], 'tab-1'))).not.toBe('null');
    });

    it('differs when geometry differs', () => {
        const one = layout([tab('tab-1', leaf('pane-1', 's1'), 'pane-1')], 'tab-1');
        const two = layout([tab('tab-1', split('split-1', [leaf('pane-1', 's1'), leaf('pane-2', 's2')]), 'pane-1')], 'tab-1');
        expect(canonicalLayoutJson(one)).not.toBe(canonicalLayoutJson(two));
    });

    it('EXCLUDES per-device viewport fields (focus, active tab, claims) — the echo-guard fix', () => {
        const root = split('split-1', [leaf('pane-1', 's1'), leaf('pane-2', 's2')]);
        const a: PersistedLayout = { tabs: [tab('tab-1', root, 'pane-1')], activeTabId: 'tab-1', claimedSessionIds: [], expandedTabIds: [] };
        const b: PersistedLayout = { tabs: [{ ...tab('tab-1', root, 'pane-2') }], activeTabId: 'tab-1', claimedSessionIds: ['s-hidden'], expandedTabIds: [] };
        expect(canonicalLayoutJson(a)).toBe(canonicalLayoutJson(b));
    });

    it('preserves browser-leaf identity (kind + machineId) — a session pane and a browser pane are not the same node', () => {
        const browser: PaneLeaf = { type: 'leaf', id: 'pane-1', kind: 'browser', sessionId: '', machineId: 'machine-a' };
        const session = leaf('pane-1', '');
        expect(canonicalLayoutJson(layout([tab('tab-1', browser, 'pane-1')], 'tab-1')))
            .not.toBe(canonicalLayoutJson(layout([tab('tab-1', session, 'pane-1')], 'tab-1')));
    });

    it('round-trips a browser leaf through the wire form — the transmitted JSON must survive parsePersistedLayout', () => {
        const browser: PaneLeaf = { type: 'leaf', id: 'pane-40', kind: 'browser', sessionId: '', machineId: 'machine-a' };
        const source = layout([tab('tab-1', split('split-1', [leaf('pane-2', 's2'), browser]), 'pane-2')], 'tab-1');

        const received = parsePersistedLayout(JSON.parse(canonicalLayoutJson(source)));

        expect(received).not.toBeNull();
        expect(received!.tabs).toHaveLength(1);
        const leaves = collectLeaves(received!.tabs[0].root);
        expect(leaves.map((l) => l.id)).toEqual(['pane-2', 'pane-40']);
        expect(leaves[1]).toMatchObject({ kind: 'browser', machineId: 'machine-a' });
    });

    it('still distinguishes expansion state (which IS shared)', () => {
        const base = tab('tab-1', leaf('pane-1', 's1'), 'pane-1');
        const collapsed: PersistedLayout = { tabs: [base], activeTabId: 'tab-1', claimedSessionIds: [], expandedTabIds: [] };
        const expanded: PersistedLayout = { tabs: [base], activeTabId: 'tab-1', claimedSessionIds: [], expandedTabIds: ['tab-2'] };
        expect(canonicalLayoutJson(collapsed)).not.toBe(canonicalLayoutJson(expanded));
    });
});

describe('compareEnvelopes (LWW tie-break)', () => {
    const env = (rev: number, ts: number, deviceId: string): WorkspaceLayoutSync =>
        ({ rev, ts, deviceId, layout: '{}' });

    it('orders by rev first', () => {
        expect(compareEnvelopes(env(5, 1, 'a'), env(4, 999, 'z'))).toBeGreaterThan(0);
        expect(compareEnvelopes(env(3, 999, 'z'), env(4, 1, 'a'))).toBeLessThan(0);
    });

    it('breaks a rev tie by ts', () => {
        expect(compareEnvelopes(env(5, 20, 'a'), env(5, 10, 'z'))).toBeGreaterThan(0);
    });

    it('breaks a rev+ts tie by deviceId, deterministically on both sides', () => {
        const a = env(5, 20, 'device-a');
        const b = env(5, 20, 'device-b');
        expect(compareEnvelopes(a, b)).toBeLessThan(0);
        expect(compareEnvelopes(b, a)).toBeGreaterThan(0);
        expect(Math.sign(compareEnvelopes(a, b))).toBe(-Math.sign(compareEnvelopes(b, a)));
    });

    it('is 0 for identical envelopes', () => {
        expect(compareEnvelopes(env(5, 20, 'a'), env(5, 20, 'a'))).toBe(0);
    });
});

describe('dropStalePendingLayout', () => {
    const env = (rev: number, ts: number, deviceId: string): WorkspaceLayoutSync =>
        ({ rev, ts, deviceId, layout: 'null' });

    it('drops a pending layout the server has already out-ordered, keeping other pending keys', () => {
        const pending = { workspaceLayout: env(2166, 100, 'phone'), viewInline: true };
        const result = dropStalePendingLayout(env(2228, 90, 'mini'), pending);
        expect(result).toEqual({ viewInline: true });
    });

    it('keeps a pending layout that is newer than the server copy', () => {
        const pending = { workspaceLayout: env(2229, 100, 'phone') };
        expect(dropStalePendingLayout(env(2228, 90, 'mini'), pending)).toBe(pending);
    });

    it('is a no-op with no server layout or no pending layout', () => {
        const pending = { workspaceLayout: env(1, 1, 'a') };
        expect(dropStalePendingLayout(null, pending)).toBe(pending);
        expect(dropStalePendingLayout(undefined, pending)).toBe(pending);
        const noLayout: { workspaceLayout?: WorkspaceLayoutSync; viewInline: boolean } = { viewInline: false };
        expect(dropStalePendingLayout(env(5, 5, 'a'), noLayout)).toBe(noLayout);
    });

    it('uses the same tie-break as the receive path (equal rev, older ts loses)', () => {
        const pending = { workspaceLayout: env(10, 50, 'phone') };
        expect(dropStalePendingLayout(env(10, 60, 'mini'), pending)).toEqual({});
        expect(dropStalePendingLayout(env(10, 40, 'mini'), pending)).toBe(pending);
    });
});

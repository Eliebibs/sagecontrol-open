import { describe, expect, it } from 'vitest';

import {
    diffWorkspace,
    focusTargetFrom,
    type Attention,
    type SnapshotLoop,
    type SnapshotTab,
    type WorkspaceSnapshot,
} from './workspaceDiff';

function pane(
    leafId: string, sessionId: string, paneNumber: number, name: string,
    attention: Attention = 'none', loops: SnapshotLoop[] = [],
    charter: string | null = null,
) {
    return { leafId, sessionId, paneNumber, name, attention, loops, charter };
}
function loop(id: string, name: string, state: string, fireCount = 0): SnapshotLoop {
    return { id, name, state, fireCount };
}
function tab(
    tabId: string,
    tabNumber: number,
    name: string,
    panes: ReturnType<typeof pane>[],
    opts: { active?: boolean; focused?: string } = {},
): SnapshotTab {
    return {
        tabId,
        tabNumber,
        name,
        active: opts.active ?? false,
        focusedLeafId: opts.focused ?? panes[0]?.leafId ?? null,
        panes,
    };
}

const base: WorkspaceSnapshot = [
    tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: true }),
];

describe('diffWorkspace', () => {
    it('reports a new tab, and does not double-report its pane', () => {
        const next = [
            ...base,
            tab('t2', 2, 'sage', [pane('l2', 's2', 1, 'wiki')]),
        ];
        expect(diffWorkspace(base, next)).toEqual(["Tab 2 'sage' added"]);
    });

    it('reports a closed tab by name', () => {
        const prev = [
            ...base,
            tab('t2', 2, 'sage', [pane('l2', 's2', 1, 'wiki')]),
        ];
        expect(diffWorkspace(prev, base)).toEqual(["Tab 'sage' closed"]);
    });

    it('reports a tab rename', () => {
        const next = [tab('t1', 1, 'Deploy', [pane('l1', 's1', 1, 'fix auth')], { active: true })];
        expect(diffWorkspace(base, next)).toEqual(["Tab 1 renamed to 'Deploy'"]);
    });

    it('reports a pane added to an existing tab', () => {
        const next = [
            tab('t1', 1, 'acme', [
                pane('l1', 's1', 1, 'fix auth'),
                pane('l3', 's3', 2, 'tests'),
            ], { active: true }),
        ];
        expect(diffWorkspace(base, next)).toEqual([
            "Pane 2 ('tests') added to tab 1 'acme'",
        ]);
    });

    it('reports a pane removed from a surviving tab', () => {
        const prev = [
            tab('t1', 1, 'acme', [
                pane('l1', 's1', 1, 'fix auth'),
                pane('l3', 's3', 2, 'tests'),
            ], { active: true }),
        ];
        expect(diffWorkspace(prev, base)).toEqual([
            "Pane ('tests') closed in tab 1 'acme'",
        ]);
    });

    it('reports an agent (pane) rename', () => {
        const next = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'ship it')], { active: true })];
        expect(diffWorkspace(base, next)).toEqual([
            "Pane 1 in tab 1 renamed to 'ship it'",
        ]);
    });

    it('reports a genuine cross-tab move but stays silent on in-tab renumbering', () => {
        const prev = [
            tab('t1', 1, 'acme', [
                pane('l1', 's1', 1, 'fix auth'),
                pane('l3', 's3', 2, 'tests'),
            ], { active: true }),
        ];
        const renumbered = [
            tab('t1', 1, 'acme', [pane('l3', 's3', 1, 'tests')], { active: true }),
        ];
        expect(diffWorkspace(prev, renumbered)).toEqual([
            "Pane ('fix auth') closed in tab 1 'acme'",
        ]);

        const moved = [
            tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: true }),
            tab('t2', 2, 'sage', [pane('l3', 's3', 1, 'tests')]),
        ];
        expect(diffWorkspace(prev, moved)).toEqual([
            "Tab 2 'sage' added",
            'Agent \'tests\' moved to tab 2, pane 1',
        ]);
    });

    it('is silent when nothing structural changed (active tab aside)', () => {
        const next = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: false })];
        expect(diffWorkspace(base, next)).toEqual([]);
    });

    describe('reorder (drag to reorder in the sidebar)', () => {
        const three: WorkspaceSnapshot = [
            tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: true }),
            tab('t2', 2, 'sage', [pane('l2', 's2', 1, 'wiki')]),
            tab('t3', 3, 'browser', [pane('l3', 's3', 1, 'scrape')]),
        ];

        it('announces the new numbering when tabs are permuted', () => {
            const dragged: WorkspaceSnapshot = [
                tab('t3', 1, 'browser', [pane('l3', 's3', 1, 'scrape')]),
                tab('t1', 2, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: true }),
                tab('t2', 3, 'sage', [pane('l2', 's2', 1, 'wiki')]),
            ];
            expect(diffWorkspace(three, dragged)).toEqual([
                "Tabs were reordered — the numbers have changed. They are now: 1 'browser', 2 'acme', 3 'sage'",
            ]);
        });

        it('stays silent when a reorder is only a re-render of the same order', () => {
            expect(diffWorkspace(three, three)).toEqual([]);
        });

        it('does not add a renumber line when a tab is closed', () => {
            const closed: WorkspaceSnapshot = [
                tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: true }),
                tab('t3', 2, 'browser', [pane('l3', 's3', 1, 'scrape')]),
            ];
            expect(diffWorkspace(three, closed)).toEqual(["Tab 'sage' closed"]);
        });

        it('does not add a renumber line when a tab is added', () => {
            const added: WorkspaceSnapshot = [
                tab('t0', 1, 'new', [pane('l0', 's0', 1, 'fresh')]),
                tab('t1', 2, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: true }),
                tab('t2', 3, 'sage', [pane('l2', 's2', 1, 'wiki')]),
                tab('t3', 4, 'browser', [pane('l3', 's3', 1, 'scrape')]),
            ];
            expect(diffWorkspace(three, added)).toEqual(["Tab 1 'new' added"]);
        });

        it('reports a reorder alongside, not instead of, other changes', () => {
            const both: WorkspaceSnapshot = [
                tab('t2', 1, 'sage', [pane('l2', 's2', 1, 'wiki', 'blocked')]),
                tab('t1', 2, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: true }),
                tab('t3', 3, 'browser', [pane('l3', 's3', 1, 'scrape')]),
            ];
            expect(diffWorkspace(three, both)).toEqual([
                "Tabs were reordered — the numbers have changed. They are now: 1 'sage', 2 'acme', 3 'browser'",
                "Pane 1 in tab 1 ('wiki') is blocked, waiting on you",
            ]);
        });
    });

    it('narrates loop transitions: armed, fired, exhausted, paused, cancelled', () => {
        const armed = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth', 'none', [loop('lp1', 'watch CI', 'armed', 0)])], { active: true })];
        expect(diffWorkspace(base, armed)).toEqual([
            "The 'fix auth' agent's loop 'watch CI' is armed",
        ]);

        const fired = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth', 'none', [loop('lp1', 'watch CI', 'armed', 1)])], { active: true })];
        expect(diffWorkspace(armed, fired)).toEqual([
            "The 'fix auth' agent's loop 'watch CI' fired",
        ]);

        const done = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth', 'none', [loop('lp1', 'watch CI', 'exhausted', 1)])], { active: true })];
        expect(diffWorkspace(fired, done)).toEqual([
            "Loop 'watch CI' is exhausted",
        ]);

        const gone = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth', 'none', [])], { active: true })];
        expect(diffWorkspace(done, gone)).toEqual([
            "Loop 'watch CI' was cancelled",
        ]);
    });

    it('narrates pause then resume of a loop', () => {
        const armed = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth', 'none', [loop('lp1', 'digest', 'armed')])], { active: true })];
        const paused = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth', 'none', [loop('lp1', 'digest', 'paused')])], { active: true })];
        expect(diffWorkspace(armed, paused)).toEqual(["Loop 'digest' is paused"]);
        expect(diffWorkspace(paused, armed)).toEqual(["Loop 'digest' resumed"]);
    });

    describe('charter transitions', () => {
        const withCharter = (charter: string | null, name = 'relationships') => [
            tab('t1', 1, 'acme', [pane('l1', 's1', 1, name, 'none', [], charter)], { active: true }),
        ];

        it('announces a charter appearing where there was none', () => {
            const before = withCharter(null);
            const after = withCharter("Own the design docs");
            expect(diffWorkspace(before, after)).toEqual([
                "Pane 1 in tab 1 ('relationships') now owns: Own the design docs",
            ]);
        });

        it('announces a material rewrite of an existing charter', () => {
            const before = withCharter('Own the CI pipeline');
            const after = withCharter('Own releases and versioning');
            expect(diffWorkspace(before, after)).toEqual([
                "Pane 1 in tab 1 ('relationships') now owns: Own releases and versioning",
            ]);
        });

        it('stays silent on whitespace and punctuation churn', () => {
            const before = withCharter('Own the CI pipeline');
            for (const cosmetic of [
                'Own the CI pipeline.',
                '  Own   the CI pipeline  ',
                'own the ci pipeline',
                'Own the CI pipeline!',
            ]) {
                expect(diffWorkspace(before, withCharter(cosmetic))).toEqual([]);
            }
        });

        it('stays silent when the charter is unchanged', () => {
            const same = withCharter('Own the CI pipeline');
            expect(diffWorkspace(same, same)).toEqual([]);
        });

        it('stays silent when a charter disappears (nothing actionable to say)', () => {
            expect(diffWorkspace(withCharter('Own the CI pipeline'), withCharter(null))).toEqual([]);
            expect(diffWorkspace(withCharter('Own the CI pipeline'), withCharter(''))).toEqual([]);
        });

        it('does not announce a charter on a brand-new pane (the pane line covers it)', () => {
            const next = [
                tab('t1', 1, 'acme', [
                    pane('l1', 's1', 1, 'fix auth'),
                    pane('l3', 's3', 2, 'wiki', 'none', [], 'Own the relationships layer'),
                ], { active: true }),
            ];
            expect(diffWorkspace(base, next)).toEqual([
                "Pane 2 ('wiki') added to tab 1 'acme'",
            ]);
        });

        it('reports a charter alongside, not instead of, other transitions', () => {
            const before = withCharter(null, 'wiki');
            const after = [
                tab('t1', 1, 'acme', [
                    pane('l1', 's1', 1, 'wiki', 'blocked', [], 'Own the relationships layer'),
                ], { active: true }),
            ];
            expect(diffWorkspace(before, after)).toEqual([
                "Pane 1 in tab 1 ('wiki') is blocked, waiting on you",
                "Pane 1 in tab 1 ('wiki') now owns: Own the relationships layer",
            ]);
        });
    });

    it('announces an agent blocking, finishing, then clearing', () => {
        const blocked = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth', 'blocked')], { active: true })];
        expect(diffWorkspace(base, blocked)).toEqual([
            "Pane 1 in tab 1 ('fix auth') is blocked, waiting on you",
        ]);

        const unread = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth', 'unread')], { active: true })];
        expect(diffWorkspace(blocked, unread)).toEqual([
            "Pane 1 in tab 1 ('fix auth') finished — output to review",
        ]);

        expect(diffWorkspace(unread, base)).toEqual([
            "Pane 1 in tab 1 ('fix auth') no longer needs attention",
        ]);
    });
});

describe('focusTargetFrom', () => {
    it('names the active tab and its focused pane with coordinates', () => {
        const snap = [
            tab('t1', 1, 'acme', [
                pane('l1', 's1', 1, 'fix auth'),
                pane('l2', 's2', 2, 'tests'),
            ], { active: false }),
            tab('t2', 2, 'sage', [
                pane('l3', 's3', 1, 'wiki'),
                pane('l4', 's4', 2, 'notes'),
            ], { active: true, focused: 'l4' }),
        ];
        expect(focusTargetFrom(snap)).toEqual({
            leafId: 'l4',
            sessionId: 's4',
            hint: "User is now looking at tab 2 ('sage'), pane 2 ('notes')",
        });
    });

    it('falls back to the first pane when the focus id is stale', () => {
        const snap = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: true, focused: 'gone' })];
        expect(focusTargetFrom(snap)?.leafId).toBe('l1');
    });

    it('returns null when no tab is active', () => {
        const snap = [tab('t1', 1, 'acme', [pane('l1', 's1', 1, 'fix auth')], { active: false })];
        expect(focusTargetFrom(snap)).toBeNull();
    });
});

import { describe, expect, it } from 'vitest';

import {
    collectLeaves,
    countLeaves,
    isLeaf,
    maxIdSuffix,
    MIN_PANE_FRACTION,
    moveLeaf,
    swapLeaves,
    parsePaneNode,
    pruneMissingSessions,
    removeLeaf,
    resizeSplit,
    resolvePendingLeaf,
    setLeafPending,
    splitLeaf,
    stripPendingLeaves,
    type PaneLeaf,
    type PaneNode,
    type PaneSplit,
} from './paneTree';

const leaf = (id: string, sessionId = 'session-a'): PaneLeaf => ({ type: 'leaf', id, sessionId });

const asSplit = (node: PaneNode | null): PaneSplit => {
    if (!node || isLeaf(node)) throw new Error('expected a split node');
    return node;
};

const twoUp = () => splitLeaf(leaf('a'), 'a', 'row', leaf('b'), 's1');

describe('resizeSplit', () => {
    it('moves one boundary and leaves the pair total intact', () => {
        const tree = asSplit(resizeSplit(twoUp(), 's1', 0, 0.2));

        expect(tree.sizes[0]).toBeCloseTo(0.7);
        expect(tree.sizes[1]).toBeCloseTo(0.3);
        expect(tree.sizes[0] + tree.sizes[1]).toBeCloseTo(1);
    });

    it('clamps so a pane cannot collapse', () => {
        const tree = asSplit(resizeSplit(twoUp(), 's1', 0, -5));

        expect(tree.sizes[0]).toBeCloseTo(MIN_PANE_FRACTION);
        expect(tree.sizes[1]).toBeCloseTo(1 - MIN_PANE_FRACTION);
    });

    it('computes from the drag-start sizes, not the current ones', () => {
        const once = asSplit(resizeSplit(twoUp(), 's1', 0, 0.1, [0.5, 0.5]));
        const twice = asSplit(resizeSplit(once, 's1', 0, 0.1, [0.5, 0.5]));

        expect(twice.sizes[0]).toBeCloseTo(0.6);
    });

    it('only touches the addressed split, leaving the outer layout alone', () => {
        const outer = asSplit(splitLeaf(twoUp(), 'b', 'column', leaf('c'), 's2'));
        const resized = asSplit(resizeSplit(outer, 's2', 0, 0.25));

        expect(resized.sizes).toEqual(outer.sizes);
        expect(asSplit(resized.children[1]).sizes[0]).toBeCloseTo(0.75);
    });

    it('ignores an out-of-range boundary', () => {
        const tree = twoUp();
        expect(resizeSplit(tree, 's1', 5, 0.1)).toBe(tree);
    });
});

describe('removeLeaf', () => {
    it('redistributes the freed space across survivors', () => {
        const base = asSplit(splitLeaf(twoUp(), 'b', 'row', leaf('c'), 's2'));
        const three: PaneSplit = {
            type: 'split', id: 's3', direction: 'row',
            children: [leaf('a'), leaf('b'), leaf('c')],
            sizes: [0.5, 0.25, 0.25],
        };
        void base;

        const after = asSplit(removeLeaf(three, 'b'));
        expect(after.children.map((c) => (c as PaneLeaf).id)).toEqual(['a', 'c']);
        expect(after.sizes[0]).toBeCloseTo(2 / 3);
        expect(after.sizes[1]).toBeCloseTo(1 / 3);
    });

    it('collapses a split left with one child', () => {
        const after = removeLeaf(twoUp(), 'b');
        expect(after && isLeaf(after)).toBe(true);
    });
});

describe('parsePaneNode', () => {
    it('round-trips a real tree', () => {
        const tree = splitLeaf(twoUp(), 'b', 'column', leaf('c'), 's2');
        const parsed = parsePaneNode(JSON.parse(JSON.stringify(tree)));

        expect(parsed).toEqual(tree);
    });

    it('rejects malformed input rather than rendering a broken tree', () => {
        expect(parsePaneNode(null)).toBeNull();
        expect(parsePaneNode({ type: 'leaf' })).toBeNull();
        expect(parsePaneNode({ type: 'split', id: 's', direction: 'row', children: [] })).toBeNull();
        expect(parsePaneNode({ type: 'split', id: 's', direction: 'diagonal', children: [leaf('a'), leaf('b')] })).toBeNull();
    });

    it('repairs missing or nonsense sizes instead of discarding the layout', () => {
        const parsed = asSplit(parsePaneNode({
            type: 'split', id: 's1', direction: 'row',
            children: [leaf('a'), leaf('b')],
            sizes: ['nope', -3],
        }));

        expect(parsed.sizes[0]).toBeCloseTo(0.5);
        expect(parsed.sizes[1]).toBeCloseTo(0.5);
    });

    it('normalises sizes that do not sum to 1', () => {
        const parsed = asSplit(parsePaneNode({
            type: 'split', id: 's1', direction: 'row',
            children: [leaf('a'), leaf('b')],
            sizes: [3, 1],
        }));

        expect(parsed.sizes[0]).toBeCloseTo(0.75);
        expect(parsed.sizes[1]).toBeCloseTo(0.25);
    });
});

describe('pruneMissingSessions', () => {
    it('drops panes whose session is gone and collapses the split', () => {
        const tree = splitLeaf(leaf('a', 'alive'), 'a', 'row', leaf('b', 'dead'), 's1');
        const pruned = pruneMissingSessions(tree, (id) => id === 'alive');

        expect(pruned && isLeaf(pruned)).toBe(true);
        expect(collectLeaves(pruned).map((l) => l.sessionId)).toEqual(['alive']);
    });

    it('returns null when nothing survives', () => {
        expect(pruneMissingSessions(leaf('a', 'dead'), () => false)).toBeNull();
    });

    it('keeps the tree untouched when every session is alive', () => {
        const tree = twoUp();
        expect(countLeaves(pruneMissingSessions(tree, () => true))).toBe(2);
    });
});

describe('pending panes (optimistic split)', () => {
    const spawning = { state: 'spawning' as const, machineId: 'm1', directory: '/p' };
    const pendingTree = (): PaneSplit => asSplit(splitLeaf(
        leaf('pane-1', 's1'),
        'pane-1',
        'row',
        { type: 'leaf', id: 'pane-2', sessionId: '', pending: spawning },
        'split-1',
    ));

    it('setLeafPending sets and clears the pending flag', () => {
        const set = setLeafPending(leaf('pane-1', 's1'), 'pane-1', spawning);
        expect((set as PaneLeaf).pending).toEqual(spawning);

        const cleared = setLeafPending(set, 'pane-1', undefined);
        expect((cleared as PaneLeaf).pending).toBeUndefined();
    });

    it('resolvePendingLeaf fills the session id and drops pending', () => {
        const resolved = resolvePendingLeaf(pendingTree(), 'pane-2', 'real');
        const filled = collectLeaves(resolved).find((l) => l.id === 'pane-2')!;
        expect(filled.sessionId).toBe('real');
        expect(filled.pending).toBeUndefined();
    });

    it('pruneMissingSessions keeps a pending leaf even though it has no session', () => {
        const pruned = pruneMissingSessions(pendingTree(), (id) => id === 's1');
        expect(pruned && collectLeaves(pruned).map((l) => l.id).sort()).toEqual(['pane-1', 'pane-2']);
    });

    it('stripPendingLeaves removes the placeholder and collapses the split', () => {
        const stripped = stripPendingLeaves(pendingTree());
        expect(stripped && isLeaf(stripped)).toBe(true);
        expect(stripped && collectLeaves(stripped).map((l) => l.sessionId)).toEqual(['s1']);
    });

    it('parsePaneNode drops a leaf with an empty session id (a stray pending leaf)', () => {
        expect(parsePaneNode({ type: 'leaf', id: 'pane-2', sessionId: '' })).toBeNull();
    });
});

describe('maxIdSuffix', () => {
    it('finds the highest numeric suffix so new ids never collide', () => {
        const tree = splitLeaf(
            { type: 'leaf', id: 'pane-3', sessionId: 's' },
            'pane-3',
            'row',
            { type: 'leaf', id: 'pane-9', sessionId: 's' },
            'split-4',
        );

        expect(maxIdSuffix(tree)).toBe(9);
    });
});

describe('swapLeaves', () => {
    const two = (): PaneNode => splitLeaf(
        { type: 'leaf', id: 'pane-1', sessionId: 'sA' },
        'pane-1', 'row',
        { type: 'leaf', id: 'pane-2', sessionId: 'sB' },
        'split-1',
    );

    it('swaps the two sessions in place, layout untouched', () => {
        const out = swapLeaves(two(), 'pane-1', 'pane-2') as PaneSplit;
        expect(out.children.map((c) => (c as PaneLeaf).sessionId)).toEqual(['sB', 'sA']);
        expect(out.children.map((c) => c.id)).toEqual(['pane-1', 'pane-2']);
        expect(out.sizes).toEqual([0.5, 0.5]);
    });

    it('is a no-op for unknown or identical ids', () => {
        const t = two();
        expect(swapLeaves(t, 'pane-1', 'pane-1')).toBe(t);
        expect(swapLeaves(t, 'pane-1', 'nope')).toBe(t);
    });
});

describe('moveLeaf (drag-and-drop)', () => {
    const three = (): PaneNode => {
        let t: PaneNode = { type: 'leaf', id: 'pane-1', sessionId: 'sA' };
        t = splitLeaf(t, 'pane-1', 'row', { type: 'leaf', id: 'pane-2', sessionId: 'sB' }, 'split-1');
        t = splitLeaf(t, 'pane-2', 'row', { type: 'leaf', id: 'pane-3', sessionId: 'sC' }, 'split-2');
        return t;
    };

    it("'right' re-splits the target slot with source AFTER the target", () => {
        const out = moveLeaf(three(), 'pane-1', 'pane-3', 'right', 'split-9');
        const leaves = collectLeaves(out);
        expect(leaves.map((l) => l.sessionId)).toEqual(['sB', 'sC', 'sA']);
        expect(countLeaves(out)).toBe(3);
    });

    it("'left' places the source BEFORE the target", () => {
        const out = moveLeaf(three(), 'pane-1', 'pane-3', 'left', 'split-9');
        expect(collectLeaves(out).map((l) => l.sessionId)).toEqual(['sB', 'sA', 'sC']);
    });

    it("'bottom' creates a column split inside the target slot", () => {
        const out = moveLeaf(three(), 'pane-1', 'pane-2', 'bottom', 'split-9');
        const findSplit9 = (n: PaneNode): PaneSplit | null => {
            if (isLeaf(n)) return null;
            if (n.id === 'split-9') return n;
            for (const c of n.children) { const f = findSplit9(c); if (f) return f; }
            return null;
        };
        const s9 = findSplit9(out)!;
        expect(s9.direction).toBe('column');
        expect(s9.children.map((c) => (c as PaneLeaf).sessionId)).toEqual(['sB', 'sA']);
    });

    it("'center' swaps sessions without changing the layout shape", () => {
        const before = three();
        const out = moveLeaf(before, 'pane-1', 'pane-3', 'center', 'split-9');
        expect(collectLeaves(out).map((l) => l.id)).toEqual(collectLeaves(before).map((l) => l.id));
        expect(collectLeaves(out).map((l) => l.sessionId)).toEqual(['sC', 'sB', 'sA']);
    });

    it('degenerate cases return the input node unchanged (=== check)', () => {
        const t = three();
        expect(moveLeaf(t, 'pane-1', 'pane-1', 'right', 'split-9')).toBe(t);
        expect(moveLeaf(t, 'nope', 'pane-2', 'right', 'split-9')).toBe(t);
        expect(moveLeaf(t, 'pane-1', 'nope', 'right', 'split-9')).toBe(t);
        const solo: PaneNode = { type: 'leaf', id: 'pane-1', sessionId: 'sA' };
        expect(moveLeaf(solo, 'pane-1', 'pane-1', 'right', 'split-9')).toBe(solo);
    });

    it('a two-pane row: dragging B to the TOP of A yields a column [B, A]', () => {
        let t: PaneNode = { type: 'leaf', id: 'pane-1', sessionId: 'sA' };
        t = splitLeaf(t, 'pane-1', 'row', { type: 'leaf', id: 'pane-2', sessionId: 'sB' }, 'split-1');
        const out = moveLeaf(t, 'pane-2', 'pane-1', 'top', 'split-9') as PaneSplit;
        expect(out.id).toBe('split-9');
        expect(out.direction).toBe('column');
        expect(out.children.map((c) => (c as PaneLeaf).sessionId)).toEqual(['sB', 'sA']);
    });
});

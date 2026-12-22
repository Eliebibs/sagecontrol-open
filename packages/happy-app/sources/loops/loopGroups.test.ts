import { describe, expect, it } from 'vitest';

import { groupLoops, type LoopGroupTab } from './loopGroups';
import type { Loop } from './loopsStore';

const loop = (id: string, sessionId: string, nextFireAt: string | null = null): Loop => ({
    id, name: id, sessionId, machineId: 'm', prompt: 'p', schedule: { kind: 'interval', seconds: 60 },
    state: 'armed', nextFireAt, lastFiredAt: null, fireCount: 0, maxFires: 10, createdBy: 'agent', createdAt: '2026-01-01T00:00:00Z',
});
const leaf = (id: string, sessionId: string) => ({ type: 'leaf', id, sessionId }) as never;
const label = { agent: (s: string) => `agent-${s}`, tab: (_t: LoopGroupTab, i: number) => `Space ${i + 1}` };

describe('groupLoops', () => {
    it('groups Space -> agent, soonest first, and sends tabless sessions to unassigned', () => {
        const tabs: LoopGroupTab[] = [
            { id: 't1', root: leaf('l1', 's1') },
            { id: 't2', root: leaf('l2', 's2') },
        ];
        const out = groupLoops(
            [loop('a', 's1', '2026-01-01T00:10:00Z'), loop('b', 's1', '2026-01-01T00:05:00Z'), loop('c', 'orphan')],
            tabs, label,
        );
        expect(out.tabGroups).toHaveLength(1);
        expect(out.tabGroups[0].label).toBe('Space 1');
        expect(out.tabGroups[0].sessions[0].loops.map((l) => l.id)).toEqual(['b', 'a']);
        expect(out.tabGroups[0].sessions[0]).toMatchObject({ tabId: 't1', leafId: 'l1' });
        expect(out.unassigned.map((g) => g.sessionId)).toEqual(['orphan']);
    });
    it('counts a hidden pane as belonging to its Space', () => {
        const tabs: LoopGroupTab[] = [{ id: 't1', root: null, hiddenLeaves: [{ leaf: { id: 'h1', sessionId: 's9' } }] }];
        const out = groupLoops([loop('a', 's9')], tabs, label);
        expect(out.unassigned).toEqual([]);
        expect(out.tabGroups[0].sessions[0]).toMatchObject({ sessionId: 's9', tabId: 't1', leafId: 'h1' });
    });
});

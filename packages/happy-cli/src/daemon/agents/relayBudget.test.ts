import { describe, expect, it } from 'vitest';
import type { AgentCard } from '@slopus/happy-wire';
import { budgetAgentsForRelay, compactCard, minimalCard } from './relayBudget';

function card(id: string, day: number, extra: Partial<AgentCard> = {}): AgentCard {
    return {
        id, name: `Agent ${id}`, charter: 'Owns the thing.\nMore detail.', digest: `Did the work ${id}.\n${'x'.repeat(2000)}`,
        machineId: 'm', projectPath: '/p', provider: 'claude',
        lineage: [{ sessionId: `s-${id}-1`, provider: 'claude', startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-02T00:00:00Z', birth: 'new' }, { sessionId: `s-${id}-2`, provider: 'claude', startedAt: '2026-01-03T00:00:00Z', endedAt: null, birth: 'resume' }],
        filesTouched: ['a.ts'], lastActiveAt: `2026-11-${String(day).padStart(2, '0')}T00:00:00Z`, state: 'dormant', tags: ['t'],
        ...extra,
    } as AgentCard;
}

describe('budgetAgentsForRelay', () => {
    it('sends everything untouched when it fits', () => {
        const cards = [card('a', 1), card('b', 2)];
        expect(budgetAgentsForRelay(cards, 1_000_000)).toBe(cards);
    });

    it('compacts the oldest dormant cards first until under budget, keeping order', () => {
        const cards = [card('new', 20), card('old', 1), card('mid', 10)];
        const full = JSON.stringify(cards).length;
        const out = budgetAgentsForRelay(cards, full - 1500);
        expect(out.map((c) => c.id)).toEqual(['new', 'old', 'mid']);
        expect(out[1].digest).toBe('Did the work old.');
        expect(out[1].lineage).toHaveLength(1);
        expect(out[1].lineage[0].sessionId).toBe('s-old-2');
        expect(out[0]).toBe(cards[0]);
        expect(out[2]).toBe(cards[2]);
    });

    it('never compacts running, parked or immortal cards', () => {
        const keep = [
            card('run', 1, { state: 'active' }),
            card('park', 1, { background: { backgroundedAt: 1, homeTabId: null, homeTabName: null } } as Partial<AgentCard>),
            card('pin', 1, { immortal: { enabledAt: 1, status: 'ready', reviveAttempts: 0 } }),
        ];
        const out = budgetAgentsForRelay([...keep, card('tail', 1)], 10);
        expect(out).toEqual(keep);
    });

    it('fits the budget however many cards there are: compact, then minimal, then left out, oldest first', () => {
        const cards = Array.from({ length: 2000 }, (_, i) => card(`c${i}`, 1 + (i % 28)));
        const running = card('run', 1, { state: 'active' });
        const placed = card('ws', 1, { workspace: { path: '/p/workspaces/x', name: 'X' } } as Partial<AgentCard>);
        const out = budgetAgentsForRelay([running, placed, ...cards], 300_000);

        expect(JSON.stringify(out).length).toBeLessThanOrEqual(300_000 + out.length);
        expect(out.slice(0, 2)).toEqual([running, placed]);
        expect(out.length).toBeLessThan(2002);
        const kept = new Set(out.map((c) => c.id));
        const oldestKept = out.slice(2).reduce((min, c) => (c.lastActiveAt < min ? c.lastActiveAt : min), '9');
        for (const c of cards) if (!kept.has(c.id)) expect(c.lastActiveAt <= oldestKept).toBe(true);
        expect(out[out.length - 1]).toMatchObject({ id: expect.any(String), name: expect.any(String), state: 'dormant' });
        expect(out[out.length - 1].lineage).toHaveLength(1);
    });

    it('steps a card down only as far as the budget needs', () => {
        const cards = [card('new', 20), card('old', 1)];
        const bytes = (list: AgentCard[]) => list.reduce((sum, c) => sum + JSON.stringify(c).length + 1, 0);

        const oneCompact = budgetAgentsForRelay(cards, bytes([cards[0], compactCard(cards[1])]));
        expect(oneCompact[0]).toBe(cards[0]);
        expect(oneCompact[1].digest).toBe('Did the work old.');

        const out = budgetAgentsForRelay(cards, bytes(cards.map(compactCard)) - 1);
        expect(out[0].digest).toBe('Did the work new.');
        expect(out[1]).toEqual(minimalCard(cards[1]));

        expect(budgetAgentsForRelay(cards, bytes([minimalCard(cards[0])])).map((c) => c.id)).toEqual(['new']);
    });

    it('compact keeps identity and state, drops the bulky fields', () => {
        const c = compactCard(card('z', 1, { alerts: [{ id: 'x' }] } as Partial<AgentCard>));
        expect(c).toMatchObject({ id: 'z', name: 'Agent z', state: 'dormant', charter: 'Owns the thing.', tags: [], filesTouched: [] });
        expect(c.alerts).toBeUndefined();
    });
});

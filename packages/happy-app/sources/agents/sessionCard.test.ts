import { describe, expect, it } from 'vitest';

import { cardOwnsSession, charterForCard, findCardForSession, sessionOwners } from './sessionCard';
import type { AgentCard } from '@/agents/agentsStore';

function card(over: Partial<AgentCard> & { id: string }): AgentCard {
    return {
        name: 'Agent',
        charter: '',
        digest: '',
        machineId: 'm1',
        projectPath: '/p',
        provider: 'claude',
        lineage: [],
        filesTouched: [],
        lastActiveAt: '2026-08-02T00:00:00.000Z',
        state: 'active',
        tags: [],
        ...over,
    } as AgentCard;
}

const ep = (sessionId: string, endedAt: string | null = null) => ({
    sessionId, provider: 'claude', startedAt: '2026-08-01T00:00:00.000Z', endedAt, birth: 'new' as const,
});

describe('cardOwnsSession', () => {
    it('matches ANY episode, not only the live one', () => {
        const resumed = card({ id: 'a', lineage: [ep('s1', '2026-08-01T10:00:00.000Z'), ep('s1')] });
        expect(cardOwnsSession(resumed, 's1')).toBe(true);

        const older = card({ id: 'b', lineage: [ep('s-old', '2026-08-01T10:00:00.000Z'), ep('s-new')] });
        expect(cardOwnsSession(older, 's-old')).toBe(true);
        expect(cardOwnsSession(older, 's-new')).toBe(true);
    });

    it('is false for an unknown session, an empty lineage, and an empty id', () => {
        expect(cardOwnsSession(card({ id: 'a', lineage: [ep('s1')] }), 'ghost')).toBe(false);
        expect(cardOwnsSession(card({ id: 'a' }), 's1')).toBe(false);
        expect(cardOwnsSession(card({ id: 'a', lineage: [ep('s1')] }), '')).toBe(false);
    });
});

describe('findCardForSession', () => {
    const cards = [
        card({ id: 'a', name: 'Relationships', charter: 'Own relationships', lineage: [ep('s-rel')] }),
        card({ id: 'b', name: 'Browser', charter: 'Own browser tests', lineage: [ep('s-br')] }),
    ];

    it('finds the owning card', () => {
        expect(findCardForSession(cards, 's-rel')?.id).toBe('a');
        expect(findCardForSession(cards, 's-br')?.id).toBe('b');
    });

    it('is null when no card claims the session', () => {
        expect(findCardForSession(cards, 'unclaimed')).toBeNull();
        expect(findCardForSession(cards, '')).toBeNull();
        expect(findCardForSession([], 's-rel')).toBeNull();
    });
});

describe('charterForCard', () => {
    it('returns the charter first line', () => {
        expect(charterForCard(card({ id: 'a', charter: 'Own the comms layer' })))
            .toBe('Own the comms layer');
    });

    it('takes only the FIRST line of a multi-line charter', () => {
        expect(charterForCard(card({ id: 'a', charter: '\n  Own the comms layer\nAnd more detail here' })))
            .toBe('Own the comms layer');
    });

    it('falls back to the digest when the charter is empty', () => {
        expect(charterForCard(card({ id: 'a', charter: '', digest: 'OWNS: the wiki at wiki/rel' })))
            .toBe('OWNS: the wiki at wiki/rel');
        expect(charterForCard(card({ id: 'a', charter: '   \n  ', digest: 'OWNS: the wiki' })))
            .toBe('OWNS: the wiki');
    });

    it('caps the digest fallback — a full digest must not ride into a voice context', () => {
        const long = 'x'.repeat(500);
        const out = charterForCard(card({ id: 'a', digest: long }))!;
        expect(out.length).toBeLessThanOrEqual(201);
        expect(out.endsWith('…')).toBe(true);
    });

    it('does not cap a charter — charters are short by construction', () => {
        const realLength = 411;
        const out = charterForCard(card({ id: 'a', charter: 'C'.repeat(realLength) }))!;
        expect(out.length).toBe(realLength);
    });

    it('is null for a card with neither, and for no card at all', () => {
        expect(charterForCard(card({ id: 'a' }))).toBeNull();
        expect(charterForCard(null)).toBeNull();
        expect(charterForCard(undefined)).toBeNull();
    });
});

describe('session owner index', () => {
    it('keeps roster order and indexes every episode once, including duplicate claims', () => {
        const a = card({ id: 'a', lineage: [ep('old'), ep('new'), ep('old')] });
        const b = card({ id: 'b', lineage: [ep('old')] });
        const cards = { a, b };
        expect(sessionOwners(cards, 'old')).toEqual([a, b]);
        expect(sessionOwners(cards, 'new')).toEqual([a]);
        expect(sessionOwners(cards, '')).toEqual([]);
        expect(sessionOwners(cards, 'missing')).toEqual([]);
        expect(sessionOwners({ b }, 'old')).toEqual([b]);
        expect(sessionOwners({ b }, 'new')).toEqual([]);
        expect(sessionOwners(cards, 'old')[0]).toBe(a);
    });

    it('walks a large registry once across repeated pane reads and invalidates on replacement', () => {
        let visits = 0;
        const cards: Record<string, AgentCard> = {};
        for (let i = 0; i < 7060; i++) {
            const item = card({ id: String(i), lineage: [ep('s' + i)] });
            Object.defineProperty(cards, item.id, { enumerable: true, get() { visits++; return item; } });
        }
        for (let i = 0; i < 180; i++) {
            expect(sessionOwners(cards, 's' + i)[0].id).toBe(String(i));
        }
        expect(visits).toBe(7060);
        const updated = card({ id: '0', lineage: [ep('rotated')] });
        const next = { ...cards, '0': updated };
        expect(sessionOwners(next, 's0')).toEqual([]);
        expect(sessionOwners(next, 'rotated')[0]).toBe(updated);
    });
});

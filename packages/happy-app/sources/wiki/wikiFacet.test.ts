import { describe, expect, it } from 'vitest';

import { findSessionWiki, readWikiFacet } from './wikiFacet';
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

const FACET = { path: 'wiki', registeredAt: 1, updatedAt: 2 };

describe('readWikiFacet', () => {
    it('reads a well-formed facet', () => {
        expect(readWikiFacet(card({ id: 'a', wiki: FACET } as any))).toEqual(FACET);
    });

    it('is undefined for a card with no wiki', () => {
        expect(readWikiFacet(card({ id: 'a' }))).toBeUndefined();
        expect(readWikiFacet(undefined)).toBeUndefined();
    });

    it('degrades a malformed facet to "no wiki" rather than rendering garbage', () => {
        expect(readWikiFacet(card({ id: 'a', wiki: {} } as any))).toBeUndefined();
        expect(readWikiFacet(card({ id: 'a', wiki: { path: '' } } as any))).toBeUndefined();
        expect(readWikiFacet(card({ id: 'a', wiki: 'wiki' } as any))).toBeUndefined();
    });

    it('defaults missing timestamps to 0 (path is the only load-bearing field)', () => {
        expect(readWikiFacet(card({ id: 'a', wiki: { path: 'wiki' } } as any)))
            .toEqual({ path: 'wiki', registeredAt: 0, updatedAt: 0 });
    });
});

describe('findSessionWiki', () => {
    const ep = (sessionId: string, endedAt: string | null = null) => ({
        sessionId, provider: 'claude', startedAt: '2026-08-01T00:00:00.000Z', endedAt, birth: 'new' as const,
    });

    it('matches the card that owns the session', () => {
        const cards = [
            card({ id: 'other', lineage: [ep('s-other')], wiki: FACET } as any),
            card({ id: 'mine', name: 'Mine', lineage: [ep('s-mine')], wiki: FACET } as any),
        ];
        expect(findSessionWiki(cards, 's-mine')).toEqual({
            ...FACET, cardId: 'mine', agentName: 'Mine', machineId: 'm1',
        });
    });

    it('matches an ENDED episode too — a resumed agent keeps its wiki visible', () => {
        const cards = [card({ id: 'a', lineage: [ep('s-old', '2026-08-01T01:00:00.000Z'), ep('s-new')], wiki: FACET } as any)];
        expect(findSessionWiki(cards, 's-old')?.cardId).toBe('a');
    });

    it('is null when the owning card has no wiki, and for unknown sessions', () => {
        const cards = [card({ id: 'a', lineage: [ep('s1')] })];
        expect(findSessionWiki(cards, 's1')).toBeNull();
        expect(findSessionWiki(cards, 'ghost')).toBeNull();
        expect(findSessionWiki(cards, '')).toBeNull();
    });
});

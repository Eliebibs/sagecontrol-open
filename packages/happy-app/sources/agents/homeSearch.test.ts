import { describe, expect, it } from 'vitest';

import { nameScore, searchFleet, type SearchableRow } from './homeSearch';
import type { AgentCard } from './agentsStore';

function card(over: Partial<AgentCard> & Pick<AgentCard, 'id'>): AgentCard {
    return {
        name: over.id,
        charter: '',
        digest: '',
        machineId: 'm1',
        projectPath: '/Users/dev/projects/acme',
        provider: 'claude',
        lineage: [],
        filesTouched: [],
        lastActiveAt: '2026-08-01T00:00:00Z',
        state: 'active',
        tags: [],
        ...over,
    } as AgentCard;
}

function liveCard(id: string, sessionId: string, over: Partial<AgentCard> = {}): AgentCard {
    return card({
        id,
        lineage: [{ sessionId, provider: 'claude', startedAt: '2026-08-01T00:00:00Z', endedAt: null, birth: 'new' }],
        ...over,
    });
}

const row = (sessionId: string, name: string, over: Partial<SearchableRow> = {}): SearchableRow => ({ sessionId, name, project: 'acme', updatedAt: 1, ...over });

function search(query: string, rows: SearchableRow[], cards: AgentCard[], texts?: Record<string, string>) {
    const cardBySession = new Map<string, AgentCard>();
    for (const c of cards) for (const ep of c.lineage) cardBySession.set(ep.sessionId, c);
    return searchFleet({ query, rows, cards, cardBySession, texts });
}
const ids = (results: ReturnType<typeof search>) => results.map((r) => `${r.kind}:${r.id}`);

describe('nameScore', () => {
    it('matches word starts in any order, then substrings, else nothing', () => {
        expect(nameScore('Mobile Agent List Search', 'list sea')).toBe(2);
        expect(nameScore('Mobile Agent List Search', 'SEARCH mobile')).toBe(2);
        expect(nameScore('Mobile Agent List Search', 'obile')).toBe(1);
        expect(nameScore('Mobile Agent List Search', 'mobile payments')).toBe(0);
        expect(nameScore('anything', '  ')).toBe(0);
    });
});

describe('searchFleet', () => {
    it('finds a fleet row by the name the list shows, even when its card is named differently', () => {
        const rows = [row('s1', 'Fable Quota Check'), row('s2', 'Release Dashboard')];
        const cards = [liveCard('c1', 's1', { name: 'sageControl' }), liveCard('c2', 's2', { name: 'acme' })];
        expect(ids(search('fable', rows, cards))).toEqual(['row:s1']);
        expect(ids(search('quota check', rows, cards))).toEqual(['row:s1']);
    });

    it('finds a row no card claims yet', () => {
        expect(ids(search('leader', [row('s2', 'Release Dashboard')], []))).toEqual(['row:s2']);
    });

    it('finds a row by what the agent does: charter, digest, tags and recent chat', () => {
        const rows = [row('s1', 'Agent One'), row('s2', 'Agent Two'), row('s3', 'Agent Three'), row('s4', 'Agent Four')];
        const cards = [
            liveCard('c1', 's1', { charter: 'Owns the webhook retries' }),
            liveCard('c2', 's2', { digest: 'Fixed the flaky login test' }),
            liveCard('c3', 's3', { tags: ['tailscale', 'funnel', 'security'] }),
            liveCard('c4', 's4'),
        ];
        expect(ids(search('stripe', rows, cards))).toEqual(['row:s1']);
        expect(ids(search('onboarding', rows, cards))).toEqual(['row:s2']);
        expect(ids(search('tailscale', rows, cards))).toEqual(['row:s3']);
        expect(ids(search('dashboard', rows, cards, { c4: 'user: how is the dashboard sorted?' }))).toEqual(['row:s4']);
    });

    it('ranks a name hit above a hit on what the agent was doing, and the newer row first on a tie', () => {
        const rows = [
            row('about', 'Agent One', { updatedAt: 9 }),
            row('named-old', 'Port audit', { updatedAt: 1 }),
            row('named-new', 'Port watcher', { updatedAt: 5 }),
        ];
        const cards = [liveCard('c1', 'about', { digest: 'closed the open port' })];
        expect(ids(search('funnel', rows, cards))).toEqual(['row:named-new', 'row:named-old', 'row:about']);
    });

    it('lists agents that are not open after the fleet rows, and never shows one agent twice', () => {
        const rows = [row('s1', 'Deploy pipeline')];
        const cards = [
            liveCard('c1', 's1', { name: 'deploy pipeline' }),
            card({ id: 'c2', name: 'deploy rollback', state: 'archived' }),
        ];
        expect(ids(search('deploy', rows, cards))).toEqual(['row:s1', 'card:c2']);
    });

    it('returns nothing for an empty query or no match', () => {
        const rows = [row('s1', 'Deploy pipeline')];
        expect(search('  ', rows, [])).toEqual([]);
        expect(search('zzzz', rows, [liveCard('c1', 's1')])).toEqual([]);
    });
});

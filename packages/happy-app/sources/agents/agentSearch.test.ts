import { describe, expect, it } from 'vitest';

import {
    searchAgents,
    matchesQuery,
    matchSnippet,
    projectLabel,
    projectLabelMap,
    charterFirstLine,
    projectFacets,
    stem,
} from './agentSearch';
import type { AgentCard } from './agentsStore';

function card(over: Partial<AgentCard> & Pick<AgentCard, 'id'>): AgentCard {
    return {
        name: over.id,
        charter: 'owns the thing',
        digest: 'did stuff',
        machineId: 'm1',
        projectPath: '/Users/dev/projects/acme',
        provider: 'claude',
        lineage: [],
        filesTouched: [],
        lastActiveAt: '2026-08-01T00:00:00Z',
        state: 'active',
        tags: [],
        ...over,
    };
}

describe('projectLabel — meaningful, not just basename', () => {
    it('normal repo → basename', () => {
        expect(projectLabel('/Users/dev/projects/acme')).toBe('acme');
        expect(projectLabel('/Users/dev/Desktop/sageControl/')).toBe('sageControl');
        expect(projectLabel('bare')).toBe('bare');
    });
    it('generic basename → last two segments (dev-env `.../project`)', () => {
        expect(projectLabel('/a/b/envs/brisk-desert/project')).toBe('brisk-desert/project');
        expect(projectLabel('/repo/src')).toBe('repo/src');
        expect(projectLabel('/x/y/app/')).toBe('y/app');
        expect(projectLabel('/foo/Workspace')).toBe('foo/Workspace');
    });
    it('contracts $HOME to ~', () => {
        expect(projectLabel('/Users/dev/code', '/Users/dev')).toBe('~/code');
        expect(projectLabel('/Users/dev/acme', '/Users/dev/')).toBe('acme');
        expect(projectLabel('/Users/dev', '/Users/dev')).toBe('~');
        expect(projectLabel('/other/acme', '/Users/dev')).toBe('acme');
    });
});

describe('projectLabelMap — collision widening across the set', () => {
    it('two DIFFERENT paths sharing a basename both widen to two segments', () => {
        const cards = [
            card({ id: 'a', projectPath: '/alpha/acme' }),
            card({ id: 'b', projectPath: '/beta/acme' }),
        ];
        const m = projectLabelMap(cards);
        expect(m.get('/alpha/acme')).toBe('alpha/acme');
        expect(m.get('/beta/acme')).toBe('beta/acme');
    });
    it('the SAME path shared by many cards is not a collision (one label)', () => {
        const cards = [
            card({ id: 'a', projectPath: '/x/acme' }),
            card({ id: 'b', projectPath: '/x/acme' }),
            card({ id: 'c', projectPath: '/y/sage' }),
        ];
        const m = projectLabelMap(cards);
        expect(m.get('/x/acme')).toBe('acme');
        expect(m.get('/y/sage')).toBe('sage');
    });
    it('uses a per-card home resolver for contraction', () => {
        const cards = [card({ id: 'a', projectPath: '/Users/dev/repo/src', machineId: 'm1' })];
        const m = projectLabelMap(cards, () => '/Users/dev');
        expect(m.get('/Users/dev/repo/src')).toBe('repo/src');
    });
});

describe('charterFirstLine', () => {
    it('is the first non-empty line', () => {
        expect(charterFirstLine('\n\nfirst\nsecond')).toBe('first');
        expect(charterFirstLine('   ')).toBe('');
    });
});

describe('matchesQuery — substring over name/charter/digest, never transcripts', () => {
    const c = card({ id: 'a', name: 'CI Watcher', charter: 'watch the build', digest: 'flaky test found' });
    it('matches on name', () => expect(matchesQuery(c, 'watcher')).toBe(true));
    it('matches on charter', () => expect(matchesQuery(c, 'build')).toBe(true));
    it('matches on digest', () => expect(matchesQuery(c, 'flaky')).toBe(true));
    it('is case-insensitive', () => expect(matchesQuery(c, 'CI')).toBe(true));
    it('misses on absent term', () => expect(matchesQuery(c, 'deploy')).toBe(false));
    it('empty query matches everything', () => expect(matchesQuery(c, '   ')).toBe(true));
});

describe('searchAgents — filter + facets + ordering', () => {
    const cards = [
        card({ id: 'live', name: 'Alpha', state: 'active', lastActiveAt: '2026-08-01T09:00:00Z' }),
        card({ id: 'arch', name: 'Beta', state: 'archived', lastActiveAt: '2026-08-01T12:00:00Z', projectPath: '/x/sage' }),
        card({ id: 'dorm', name: 'Gamma', state: 'dormant', lastActiveAt: '2026-08-01T08:00:00Z' }),
    ];

    it('filters by state facet', () => {
        expect(searchAgents(cards, { facets: { state: 'archived' } }).map((c) => c.id)).toEqual(['arch']);
    });

    it('filters by project facet (archived stays hidden without its facet)', () => {
        expect(searchAgents(cards, { facets: { project: 'sage' } }).map((c) => c.id)).toEqual([]);
        expect(searchAgents(cards, { facets: { project: 'sage', state: 'archived' } }).map((c) => c.id)).toEqual(['arch']);
    });

    it('filters by query word from charter', () => {
        const tagged = [...cards, card({ id: 'q', name: 'Delta', charter: 'deploy the release' })];
        expect(searchAgents(tagged, { query: 'deploy' }).map((c) => c.id)).toEqual(['q']);
    });

    it('orders live agents first, then most-recent; archived hidden by default', () => {
        expect(searchAgents(cards).map((c) => c.id)).toEqual(['live', 'dorm']);
    });

    it('honours an injected liveness predicate', () => {
        const isLive = (c: AgentCard) => c.id === 'dorm';
        expect(searchAgents(cards, { isLive }).map((c) => c.id)[0]).toBe('dorm');
    });
});

describe('projectFacets', () => {
    it('returns distinct project labels, sorted', () => {
        const cards = [
            card({ id: 'a', projectPath: '/x/acme' }),
            card({ id: 'b', projectPath: '/y/sage' }),
        ];
        expect(projectFacets(cards)).toEqual(['acme', 'sage']);
    });
    it('widens colliding basenames so chips stay distinguishable', () => {
        const cards = [
            card({ id: 'a', projectPath: '/x/acme' }),
            card({ id: 'b', projectPath: '/y/sage' }),
            card({ id: 'c', projectPath: '/z/acme' }),
        ];
        expect(projectFacets(cards)).toEqual(['sage', 'x/acme', 'z/acme']);
    });
});

describe('sageImmortal — kept-by-default roster', () => {
    const kept = (over: Partial<AgentCard> = {}) => card({
        id: 'kept-1', name: 'Relationships', charter: 'owns comms',
        immortal: { enabledAt: 1, status: 'ready', reviveAttempts: 0 },
        ...over,
    } as any);
    const trash = (over: Partial<AgentCard> = {}) => card({
        id: 'trash-1', name: 'Scratch', charter: 'one-off poke', ...over,
    } as any);

    it('immortalOnly keeps marked agents and drops the rest', () => {
        const out = searchAgents([kept(), trash()], { immortalOnly: true });
        expect(out.map((c) => c.id)).toEqual(['kept-1']);
    });

    it('is off by default — the All facet still shows everything', () => {
        const out = searchAgents([kept(), trash()]);
        expect(out.map((c) => c.id).sort()).toEqual(['kept-1', 'trash-1']);
    });

    it('a QUERY overrides kept-only: an unkept agent is still findable', () => {
        const out = searchAgents([kept(), trash()], { immortalOnly: true, query: 'scratch' });
        expect(out.map((c) => c.id)).toEqual(['trash-1']);
    });
});

describe('ranked search — fuzzy, multi-word, relevance-ordered', () => {
    it('matches multi-word queries out of order across fields', () => {
        const a = card({ id: 'a', name: 'roster', charter: 'owns the onboarding flow for acme' });
        const b = card({ id: 'b', name: 'other', charter: 'billing pipeline', projectPath: '/x/sage' });
        const out = searchAgents([a, b], { query: 'acme onboarding' });
        expect(out.map((c) => c.id)).toEqual(['a']);
    });

    it('survives a typo (fuzzy)', () => {
        const a = card({ id: 'a', charter: 'owns the onboarding flow' });
        expect(searchAgents([a], { query: 'onbaording' }).map((c) => c.id)).toEqual(['a']);
    });

    it('one dead term does not kill the query (typo in the query)', () => {
        const a = card({ id: 'a', charter: 'owns the purple-elephant test feature' });
        expect(searchAgents([a], { query: 'purpel elephant' }).map((c) => c.id)).toEqual(['a']);
    });

    it('ranks a name hit above a digest hit', () => {
        const a = card({ id: 'a', name: 'roster search', charter: 'x', digest: '' });
        const b = card({ id: 'b', name: 'other', digest: 'mentioned roster search once' });
        expect(searchAgents([a, b], { query: 'roster search' })[0].id).toBe('a');
    });

    it('keeps substring recall for tokens minisearch cannot match (mid-word)', () => {
        const a = card({ id: 'a', charter: 'works on sageControl resume' });
        expect(searchAgents([a], { query: 'ageContr' }).map((c) => c.id)).toEqual(['a']);
    });

    it('a QUERY always spans archived cards, even without includeArchived', () => {
        const a = card({ id: 'a', state: 'archived', charter: 'settings header rename' });
        expect(searchAgents([a], { query: 'groceries' }).map((c) => c.id)).toEqual(['a']);
        expect(searchAgents([a], {}).map((c) => c.id)).toEqual([]);
    });

    it('lets a strongly matching archived card outrank a weakly matching live one', () => {
        const live = card({ id: 'live', state: 'active', name: 'x', charter: '', digest: 'once touched search' });
        const archived = card({ id: 'arch', state: 'archived', name: 'search overhaul', charter: 'owns roster search ranking' });
        const out = searchAgents([live, archived], { query: 'roster search ranking', includeArchived: true });
        expect(out[0].id).toBe('arch');
    });

    it('empty query keeps the browse order (live first, then recency)', () => {
        const older = card({ id: 'o', state: 'dormant', lineage: [], lastActiveAt: '2026-01-01T00:00:00Z' });
        const live = card({ id: 'l', state: 'active', lastActiveAt: '2026-02-01T00:00:00Z' });
        expect(searchAgents([older, live], {}).map((c) => c.id)).toEqual(['l', 'o']);
    });
});

describe('search quality — all-terms first, stems, transcripts, snippets ', () => {
    it('prefers cards carrying every query word over cards matching one common word', () => {
        const a = card({ id: 'a', charter: 'owns the search model and ranking experiments' });
        const b = card({ id: 'b', charter: 'owns the search dashboard' });
        const c = card({ id: 'c', charter: 'owns ranking pages' });
        expect(searchAgents([a, b, c], { query: 'search ranking' }).map((x) => x.id)).toEqual(['a']);
    });

    it('falls back to any-term when no card carries all of them', () => {
        const a = card({ id: 'a', charter: 'owns the search dashboard' });
        expect(searchAgents([a], { query: 'search unicorns' }).map((x) => x.id)).toEqual(['a']);
    });

    it('stems: payments finds payment, onboarded finds onboarding', () => {
        const a = card({ id: 'a', charter: 'upcoming payment schedule' });
        const b = card({ id: 'b', charter: 'the onboarding flow' });
        expect(searchAgents([a, b], { query: 'payments' }).map((x) => x.id)).toEqual(['a']);
        expect(searchAgents([a, b], { query: 'onboarded' }).map((x) => x.id)).toEqual(['b']);
        expect(stem('experiments')).toBe('experiment');
        expect(stem('ranking')).toBe('ranking');
        expect(stem('rpi')).toBe('rpi');
    });

    it('does not fuzz short words into different words (rpi ≠ api)', () => {
        const a = card({ id: 'a', charter: 'owns the public api gateway' });
        expect(searchAgents([a], { query: 'rpi' })).toEqual([]);
    });

    it('finds a master by a topic that only came up in its recent conversation', () => {
        const a = card({ id: 'a', name: 'Office supplies', charter: 'owns the supplies ledger' });
        const texts = { a: 'You: what about the old printer sale? Agent: the printer sale closes Friday.' };
        expect(searchAgents([a], { query: 'printer sale' })).toEqual([]);
        expect(searchAgents([a], { query: 'printer sale', texts }).map((x) => x.id)).toEqual(['a']);
    });

    it('explains the match with a snippet from the field that carried it', () => {
        const a = card({ id: 'a', name: 'Office supplies', charter: 'owns the supplies ledger, stock and every upcoming payment', digest: '' });
        const snip = matchSnippet(a, 'runway')!;
        expect(snip.source).toBe('charter');
        expect(snip.text).toContain('runway');
        const chat = matchSnippet(a, 'printer sale', 'long preamble '.repeat(20) + 'the old printer sale closes Friday' + ' trailing words'.repeat(20))!;
        expect(chat.source).toBe('chat');
        expect(chat.text.startsWith('…')).toBe(true);
        expect(chat.text).toContain('printer sale');
        expect(chat.terms).toContain('boat');
        expect(matchSnippet(a, 'unicorn')).toBeNull();
    });
});

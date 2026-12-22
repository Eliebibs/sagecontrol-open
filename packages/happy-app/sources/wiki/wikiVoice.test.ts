import { describe, it, expect, vi } from 'vitest';

import {
    resolveWikiAgent,
    wikiListVoice,
    wikiReadVoice,
    wikiSearchVoice,
    VOICE_WIKI_HIT_CHARS,
    VOICE_WIKI_MAX_HITS,
    VOICE_WIKI_READ_CHARS,
    type WikiResolveDeps,
    type WikiTransport,
} from './wikiVoice';
import type { AgentCard } from '@/agents/agentsStore';

vi.mock('@/sync/ops', () => ({
    wikiListRPC: vi.fn(),
    wikiReadRPC: vi.fn(),
    wikiSearchRPC: vi.fn(),
}));

const cards: AgentCard[] = [];
vi.mock('@/agents/agentsStore', () => ({
    allAgents: () => cards,
    agentById: (id: string) => cards.find((c) => c.id === id),
}));

function card(over: Partial<AgentCard> & { id: string; name: string }): AgentCard {
    return {
        charter: '',
        digest: '',
        machineId: 'machine-1',
        projectPath: '/Users/dev/sage',
        provider: 'claude',
        lineage: [{ sessionId: `sess-${over.id}`, startedAt: '', endedAt: null, birth: 'spawn' }],
        filesTouched: [],
        lastActiveAt: new Date().toISOString(),
        state: 'active',
        tags: [],
        ...over,
    } as unknown as AgentCard;
}

function fakeResolveAgent(options: { name?: string }, among: AgentCard[]): AgentCard | { error: string } {
    const q = (options.name ?? '').trim().toLowerCase();
    if (!q) return { error: 'Say which agent — by name.' };
    const exact = among.filter((c) => c.name.trim().toLowerCase() === q);
    if (exact.length === 1) return exact[0];
    const matches = among.filter((c) => `${c.name}\n${c.charter}\n${c.digest}`.toLowerCase().includes(q));
    if (matches.length === 0) return { error: `No agent matches "${options.name}".` };
    if (matches.length === 1) return matches[0];
    return { error: `"${options.name}" matches ${matches.length} agents: ${matches.map((c) => c.name).join(', ')}. Which one?` };
}

function deps(over: Partial<WikiResolveDeps> = {}): WikiResolveDeps {
    return {
        resolveAgent: fakeResolveAgent,
        focusedSessionId: () => null,
        cardForSession: (sid) => cards.find((c) => c.lineage.some((e) => e.sessionId === sid)) ?? null,
        ...over,
    };
}

function transport(over: Partial<WikiTransport> = {}): WikiTransport {
    return {
        list: vi.fn(async () => ({ ok: true, files: [] })),
        read: vi.fn(async () => ({ ok: true, content: '' })),
        search: vi.fn(async () => ({ ok: true, hits: [] })),
        ...over,
    } as WikiTransport;
}

function setRoster(...next: AgentCard[]) {
    cards.length = 0;
    cards.push(...next);
}

const WIKI = { path: 'wiki/relationships', registeredAt: 1, updatedAt: 2 };

describe('resolveWikiAgent — addressing', () => {
    it('refuses honestly when no agent keeps a wiki', () => {
        setRoster(card({ id: 'a', name: 'sage' }));
        const r = resolveWikiAgent({}, deps());
        expect(r).toEqual({ error: expect.stringContaining('No agent here keeps a wiki') });
    });

    it('defaults to the focused pane’s agent', () => {
        const rel = card({ id: 'rel', name: 'Design docs wiki', wiki: WIKI } as never);
        const other = card({ id: 'oth', name: 'notes agent', wiki: WIKI } as never);
        setRoster(rel, other);
        const r = resolveWikiAgent({}, deps({ focusedSessionId: () => 'sess-rel' }));
        expect('card' in r && r.card.id).toBe('rel');
    });

    it('falls back to the only wiki on the roster when nothing is focused', () => {
        const rel = card({ id: 'rel', name: 'Design docs wiki', wiki: WIKI } as never);
        setRoster(rel, card({ id: 'plain', name: 'sage' }));
        const r = resolveWikiAgent({}, deps());
        expect('card' in r && r.card.id).toBe('rel');
    });

    it('asks which one when several wikis exist and none is focused', () => {
        setRoster(
            card({ id: 'a', name: 'Relationships wiki', wiki: WIKI } as never),
            card({ id: 'b', name: 'Releases wiki', wiki: WIKI } as never),
        );
        const r = resolveWikiAgent({}, deps());
        expect(r).toEqual({ error: expect.stringContaining('Which agent') });
    });

    it('a focused pane whose agent has NO wiki still resolves the only wiki there is', () => {
        const rel = card({ id: 'rel', name: 'Design docs wiki', wiki: WIKI } as never);
        setRoster(rel, card({ id: 'plain', name: 'sageControl' }));
        const r = resolveWikiAgent({}, deps({ focusedSessionId: () => 'sess-plain' }));
        expect('card' in r && r.card.id).toBe('rel');
    });

    it('narrows to wiki-owning agents, so a roster-wide collision still resolves', () => {
        const rel = card({ id: 'rel', name: 'Design docs wiki', wiki: WIKI } as never);
        setRoster(
            rel,
            card({ id: 'n1', name: 'Sage — open session', digest: 'updated the wiki' }),
            card({ id: 'n2', name: 'Sage — open session', digest: 'wiki panel work' }),
            card({ id: 'n3', name: 'wiki panel e2e' }),
        );
        expect(fakeResolveAgent({ name: 'wiki' }, cards)).toEqual({ error: expect.stringContaining('matches 4 agents') });
        const r = resolveWikiAgent({ agent: 'wiki' }, deps());
        expect('card' in r && r.card.id).toBe('rel');
    });

    it('still refuses a genuine collision AMONG wiki owners, naming them', () => {
        setRoster(
            card({ id: 'a', name: 'Relationships wiki', wiki: WIKI } as never),
            card({ id: 'b', name: 'Releases wiki', wiki: WIKI } as never),
        );
        const r = resolveWikiAgent({ agent: 'wiki' }, deps());
        expect(r).toEqual({ error: expect.stringContaining('matches 2 agents') });
        expect((r as { error: string }).error).toContain('Relationships wiki');
    });

    it('says "keeps no wiki" for a real agent that has none — not "no match"', () => {
        setRoster(
            card({ id: 'rel', name: 'Design docs wiki', wiki: WIKI } as never),
            card({ id: 'br', name: 'browser agent' }),
        );
        const r = resolveWikiAgent({ agent: 'browser agent' }, deps());
        expect(r).toEqual({ error: 'browser agent does not keep a wiki.' });
    });

    it('addresses the LATEST lineage episode of a resumed agent', () => {
        const resumed = card({
            id: 'rel',
            name: 'Design docs wiki',
            wiki: WIKI,
            lineage: [
                { sessionId: 'old-episode', startedAt: '', endedAt: 'x', birth: 'spawn' },
                { sessionId: 'live-episode', startedAt: '', endedAt: null, birth: 'resume' },
            ],
        } as never);
        setRoster(resumed);
        const r = resolveWikiAgent({}, deps());
        expect('address' in r && r.address).toEqual({ machineId: 'machine-1', sessionId: 'live-episode' });
    });
});

describe('wikiSearchVoice', () => {
    it('returns hits with the file each came from', async () => {
        setRoster(card({ id: 'rel', name: 'Design docs wiki', wiki: WIKI } as never));
        const t = transport({
            search: vi.fn(async () => ({ ok: true, hits: [{ path: 'jane-doe.md', line: 12, text: 'Jane runs ops.' }] })),
        });
        const r = await wikiSearchVoice({ query: 'Jane' }, deps(), t);
        expect(r.ok).toBe(true);
        expect(r.hits).toEqual([{ path: 'jane-doe.md', line: 12, text: 'Jane runs ops.' }]);
        expect(t.search).toHaveBeenCalledWith('machine-1', 'sess-rel', 'Jane');
    });

    it('caps the number of hits and says there is more', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const many = Array.from({ length: 40 }, (_, i) => ({ path: `p${i}.md`, line: i, text: `hit ${i}` }));
        const r = await wikiSearchVoice({ query: 'hit' }, deps(), transport({ search: vi.fn(async () => ({ ok: true, hits: many })) }));
        expect((r.hits as unknown[]).length).toBe(VOICE_WIKI_MAX_HITS);
        expect(r.truncated).toBe(true);
        expect(r.message).toContain('there is more');
    });

    it('clips a long snippet rather than speaking a paragraph', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const long = 'x'.repeat(VOICE_WIKI_HIT_CHARS * 3);
        const r = await wikiSearchVoice({ query: 'xx' }, deps(), transport({
            search: vi.fn(async () => ({ ok: true, hits: [{ path: 'a.md', line: 1, text: long }] })),
        }));
        const [hit] = r.hits as { text: string }[];
        expect(hit.text.length).toBeLessThanOrEqual(VOICE_WIKI_HIT_CHARS + 1);
        expect(hit.text.endsWith('…')).toBe(true);
    });

    it('reports "nothing mentions that" as a real answer, not an error', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const r = await wikiSearchVoice({ query: 'zzz' }, deps(), transport());
        expect(r.ok).toBe(true);
        expect(r.message).toContain('Nothing');
    });

    it('rejects a one-character query before any round trip', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const t = transport();
        const r = await wikiSearchVoice({ query: 'a' }, deps(), t);
        expect(r.ok).toBe(false);
        expect(t.search).not.toHaveBeenCalled();
    });

    it('speaks the daemon’s refusal when the wiki root has moved', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const r = await wikiSearchVoice({ query: 'anything' }, deps(), transport({
            search: vi.fn(async () => ({ ok: false, error: 'registered wiki folder not found: wiki/relationships' })),
        }));
        expect(r.ok).toBe(false);
        expect(r.message).toContain('registered wiki folder not found');
    });

    it('degrades to speech when the daemon is down', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const r = await wikiSearchVoice({ query: 'anything' }, deps(), transport({
            search: vi.fn(async () => ({ ok: false, error: 'No response from daemon' })),
        }));
        expect(r.ok).toBe(false);
        expect(r.message).toContain('No response from daemon');
    });
});

describe('wikiReadVoice', () => {
    it('reads a page and reports it whole when it fits', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const r = await wikiReadVoice({ path: 'jane-doe.md' }, deps(), transport({
            read: vi.fn(async () => ({ ok: true, content: '# Jane\nRuns ops.' })),
        }));
        expect(r.ok).toBe(true);
        expect(r.content).toContain('Runs ops.');
        expect(r.truncated).toBe(false);
    });

    it('truncates a long page and SAYS it is longer', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const r = await wikiReadVoice({ path: 'big.md' }, deps(), transport({
            read: vi.fn(async () => ({ ok: true, content: 'word '.repeat(4000) })),
        }));
        expect((r.content as string).length).toBeLessThanOrEqual(VOICE_WIKI_READ_CHARS + 1);
        expect(r.truncated).toBe(true);
        expect(r.message).toContain('longer than this');
    });

    it('stays truncated when the DAEMON already cut it, even if short enough for us', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const r = await wikiReadVoice({ path: 'huge.md' }, deps(), transport({
            read: vi.fn(async () => ({ ok: true, content: 'short', truncated: true, size: 900_000 })),
        }));
        expect(r.truncated).toBe(true);
    });

    it('passes a path-escape refusal through verbatim', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const r = await wikiReadVoice({ path: '../../.ssh/id_rsa' }, deps(), transport({
            read: vi.fn(async () => ({ ok: false, error: 'path must not traverse out of the wiki root ("..")' })),
        }));
        expect(r.ok).toBe(false);
        expect(r.message).toContain('must not traverse out of the wiki root');
    });

    it('needs a path', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const t = transport();
        expect((await wikiReadVoice({ path: '  ' }, deps(), t)).ok).toBe(false);
        expect(t.read).not.toHaveBeenCalled();
    });
});

describe('wikiListVoice', () => {
    it('lists pages', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const r = await wikiListVoice({}, deps(), transport({
            list: vi.fn(async () => ({ ok: true, files: [{ path: 'a.md', size: 1, mtime: 0 }, { path: 'b.md', size: 1, mtime: 0 }] })),
        }));
        expect(r.ok).toBe(true);
        expect(r.files).toEqual(['a.md', 'b.md']);
    });

    it('caps a big wiki and tells the model to search instead', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const files = Array.from({ length: 120 }, (_, i) => ({ path: `p${i}.md`, size: 1, mtime: 0 }));
        const r = await wikiListVoice({}, deps(), transport({ list: vi.fn(async () => ({ ok: true, files })) }));
        expect(r.truncated).toBe(true);
        expect(r.message).toContain('Search it');
    });

    it('an empty wiki is an answer, not a failure', async () => {
        setRoster(card({ id: 'rel', name: 'rel wiki', wiki: WIKI } as never));
        const r = await wikiListVoice({}, deps(), transport());
        expect(r.ok).toBe(true);
        expect(r.message).toContain('no pages yet');
    });
});

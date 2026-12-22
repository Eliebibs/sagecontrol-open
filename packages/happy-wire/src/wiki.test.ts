import { describe, expect, it } from 'vitest';
import { AgentCardSchema } from './agents';
import {
  AgentWikiFacetSchema,
  WikiListResultSchema,
  WikiReadResultSchema,
  WikiSearchResultSchema,
  WIKI_PATH_MAX_BYTES,
  WIKI_READ_MAX_BYTES,
  WIKI_LIST_MAX_FILES,
  WIKI_SEARCH_MAX_HITS,
  WIKI_QUERY_MIN_CHARS,
  WIKI_QUERY_MAX_CHARS,
} from './wiki';

const BASE_CARD = {
  id: 'card-1',
  name: 'wiki agent',
  charter: 'owns the wiki',
  digest: 'did things',
  machineId: 'mach-1',
  projectPath: '/repo/acme',
  provider: 'claude' as const,
  lineage: [{ sessionId: 'sess-1', provider: 'claude', startedAt: 'now', endedAt: null, birth: 'new' as const }],
  filesTouched: [],
  lastActiveAt: 'now',
  state: 'active' as const,
  tags: [],
};

describe('sageWiki card facet', () => {
  it('is optional — a card with no wiki still parses', () => {
    const parsed = AgentCardSchema.parse(BASE_CARD);
    expect(parsed.wiki).toBeUndefined();
  });

  it('round-trips a registered facet on the card', () => {
    const parsed = AgentCardSchema.parse({
      ...BASE_CARD,
      wiki: { path: 'wiki', registeredAt: 1000, updatedAt: 2000 },
    });
    expect(parsed.wiki).toEqual({ path: 'wiki', registeredAt: 1000, updatedAt: 2000 });
  });

  it('rejects a facet missing daemon-owned timestamps', () => {
    expect(AgentCardSchema.safeParse({ ...BASE_CARD, wiki: { path: 'wiki' } }).success).toBe(false);
    expect(AgentWikiFacetSchema.safeParse({ path: 'wiki', registeredAt: 1, updatedAt: '2' }).success).toBe(false);
  });

  it('rejects a non-string path', () => {
    expect(AgentWikiFacetSchema.safeParse({ path: 7, registeredAt: 1, updatedAt: 2 }).success).toBe(false);
  });
});

describe('sageWiki RPC result shapes', () => {
  it('carries a clean error shape instead of throwing', () => {
    expect(WikiListResultSchema.parse({ ok: false, error: 'no wiki registered' })).toEqual({ ok: false, error: 'no wiki registered' });
    expect(WikiReadResultSchema.parse({ ok: false, error: 'outside the wiki root' }).ok).toBe(false);
    expect(WikiSearchResultSchema.parse({ ok: false, error: 'query too short' }).ok).toBe(false);
  });

  it('parses successful payloads', () => {
    expect(WikiListResultSchema.parse({ ok: true, files: [{ path: 'index.md', size: 12, mtime: 5 }] }).files).toHaveLength(1);
    expect(WikiReadResultSchema.parse({ ok: true, content: '# hi', truncated: false, size: 4 }).content).toBe('# hi');
    expect(WikiSearchResultSchema.parse({ ok: true, hits: [{ path: 'a.md', line: 3, text: 'match' }] }).hits).toHaveLength(1);
  });
});

describe('sageWiki caps', () => {
  it('pins the bounds the daemon enforces', () => {
    expect(WIKI_PATH_MAX_BYTES).toBe(256);
    expect(WIKI_READ_MAX_BYTES).toBe(262144);
    expect(WIKI_LIST_MAX_FILES).toBe(500);
    expect(WIKI_SEARCH_MAX_HITS).toBe(200);
    expect(WIKI_QUERY_MIN_CHARS).toBe(2);
    expect(WIKI_QUERY_MAX_CHARS).toBe(128);
  });
});

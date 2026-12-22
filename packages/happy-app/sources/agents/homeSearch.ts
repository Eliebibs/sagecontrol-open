import type { AgentCard } from './agentsStore';
import { rankAgents, searchAgents, type HomeResolver } from './agentSearch';

export interface SearchableRow {
    sessionId: string;
    name: string;
    project: string;
    updatedAt: number;
}

export type HomeSearchResult<R extends SearchableRow> =
    | { kind: 'row'; id: string; row: R; card: AgentCard | null }
    | { kind: 'card'; id: string; card: AgentCard };

const NAME_WEIGHT = 100;

export function nameScore(text: string, query: string): number {
    const terms = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (terms.length === 0) return 0;
    const hay = text.toLowerCase();
    const words = hay.split(/[^\p{L}\p{N}]+/u);
    if (terms.every((term) => words.some((w) => w.startsWith(term)))) return 2;
    return terms.every((term) => hay.includes(term)) ? 1 : 0;
}

export function searchFleet<R extends SearchableRow>(opts: {
    query: string;
    rows: readonly R[];
    cards: AgentCard[];
    cardBySession: ReadonlyMap<string, AgentCard>;
    texts?: Readonly<Record<string, string>>;
    getHome?: HomeResolver;
}): HomeSearchResult<R>[] {
    if (!opts.query.trim()) return [];
    const cardScores = rankAgents(opts.cards, opts.query, opts.texts);
    const shown = new Set<string>();
    const scored: Array<{ row: R; card: AgentCard | null; score: number }> = [];
    for (const row of opts.rows) {
        const card = opts.cardBySession.get(row.sessionId) ?? null;
        const score = NAME_WEIGHT * nameScore(`${row.name} ${row.project}`, opts.query) + (card ? cardScores.get(card.id) ?? 0 : 0);
        if (score <= 0) continue;
        scored.push({ row, card, score });
        if (card) shown.add(card.id);
    }
    scored.sort((a, b) => b.score - a.score || b.row.updatedAt - a.row.updatedAt);

    const merged: HomeSearchResult<R>[] = scored.map(({ row, card }) => ({ kind: 'row', id: row.sessionId, row, card }));
    for (const card of searchAgents(opts.cards, { query: opts.query, includeArchived: true, getHome: opts.getHome, texts: opts.texts })) {
        if (!shown.has(card.id)) merged.push({ kind: 'card', id: card.id, card });
    }
    return merged;
}

import MiniSearch from 'minisearch';

import type { AgentCard, AgentState } from './agentsStore';

export interface AgentFacets {
    state?: AgentState | null;
    project?: string | null;
}

export interface SearchAgentsOptions {
    query?: string;
    facets?: AgentFacets;
    isLive?: (card: AgentCard) => boolean;
    getHome?: HomeResolver;
    includeArchived?: boolean;
    texts?: Readonly<Record<string, string>>;
    immortalOnly?: boolean;
}

const GENERIC_BASENAMES = new Set(['project', 'src', 'app', 'repo', 'code', 'workspace']);

function contractHome(projectPath: string, homeDir?: string): string {
    if (!homeDir) return projectPath;
    const home = homeDir.replace(/[/\\]+$/, '');
    if (!home) return projectPath;
    if (projectPath === home) return '~';
    if (projectPath.startsWith(home + '/') || projectPath.startsWith(home + '\\')) {
        return '~' + projectPath.slice(home.length);
    }
    return projectPath;
}

function pathSegments(projectPath: string, homeDir?: string): string[] {
    const contracted = contractHome(projectPath, homeDir).replace(/[/\\]+$/, '');
    return contracted.split(/[/\\]/).filter(Boolean);
}

function lastSegments(segs: string[], n: number): string {
    if (segs.length === 0) return '';
    return segs.slice(Math.max(0, segs.length - n)).join('/');
}

export function projectLabel(projectPath: string, homeDir?: string): string {
    const segs = pathSegments(projectPath, homeDir);
    if (segs.length === 0) return projectPath;
    const base = segs[segs.length - 1];
    if (GENERIC_BASENAMES.has(base.toLowerCase())) {
        return lastSegments(segs, 2);
    }
    return base;
}

export type HomeResolver = (card: AgentCard) => string | undefined;

export function projectLabelMap(cards: AgentCard[], getHome?: HomeResolver): Map<string, string> {
    const homeByPath = new Map<string, string | undefined>();
    for (const c of cards) {
        if (!homeByPath.has(c.projectPath)) homeByPath.set(c.projectPath, getHome?.(c));
    }

    const baseByPath = new Map<string, string>();
    const pathsByLabel = new Map<string, Set<string>>();
    for (const [path, home] of homeByPath) {
        const label = projectLabel(path, home);
        baseByPath.set(path, label);
        if (!pathsByLabel.has(label)) pathsByLabel.set(label, new Set());
        pathsByLabel.get(label)!.add(path);
    }

    const resolved = new Map<string, string>();
    for (const [path, label] of baseByPath) {
        const collides = (pathsByLabel.get(label)?.size ?? 0) > 1;
        resolved.set(path, collides ? lastSegments(pathSegments(path, homeByPath.get(path)), 2) : label);
    }
    return resolved;
}

export function charterFirstLine(charter: string): string {
    for (const line of charter.split('\n')) {
        const trimmed = line.trim();
        if (trimmed) return trimmed;
    }
    return '';
}

export function matchesQuery(card: AgentCard, q: string): boolean {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    const haystack = `${card.name}\n${card.charter}\n${card.digest}`.toLowerCase();
    return haystack.includes(needle);
}

function stateIsLive(card: AgentCard): boolean {
    return card.state === 'active' || card.state === 'dormant';
}

export function stem(term: string): string {
    let t = term.toLowerCase().replace(/'s$/, '');
    if (t.length > 5 && t.endsWith('ed')) t = t.slice(0, -2);
    else if (t.length > 4 && t.endsWith('es')) t = t.slice(0, -2);
    else if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) t = t.slice(0, -1);
    return t;
}

const SEARCH_OPTIONS = {
    boost: { name: 3, charter: 2, digest: 1.5, tags: 2, recent: 0.75 },
    prefix: true,
    fuzzy: (term: string) => (term.length >= 5 ? 0.2 : false),
} as const;

let indexCache: { cards: AgentCard[]; texts: Readonly<Record<string, string>> | undefined; index: MiniSearch } | null = null;
function indexFor(cards: AgentCard[], texts?: Readonly<Record<string, string>>): MiniSearch {
    if (indexCache?.cards === cards && indexCache.texts === texts) return indexCache.index;
    const index = new MiniSearch({
        fields: ['name', 'charter', 'digest', 'tags', 'project', 'recent'],
        processTerm: (term) => {
            const t = stem(term);
            return t.length > 1 ? t : null;
        },
        searchOptions: { ...SEARCH_OPTIONS, combineWith: 'OR' },
    });
    index.addAll(cards.map((c) => ({
        id: c.id,
        name: c.name,
        charter: c.charter,
        digest: c.digest,
        tags: c.tags.join(' '),
        project: c.projectPath,
        recent: texts?.[c.id] ?? '',
    })));
    indexCache = { cards, texts, index };
    return index;
}

export function rankAgents(cards: AgentCard[], query: string, texts?: Readonly<Record<string, string>>): Map<string, number> {
    const scores = new Map<string, number>();
    const q = query.trim();
    if (!q) return scores;
    const index = indexFor(cards, texts);
    const strict = index.search(q, { ...SEARCH_OPTIONS, combineWith: 'AND' });
    const hits = strict.length > 0 ? strict : index.search(q, { ...SEARCH_OPTIONS, combineWith: 'OR' });
    for (const hit of hits) {
        scores.set(String(hit.id), hit.score);
    }
    for (const c of cards) {
        if (!scores.has(c.id) && (matchesQuery(c, q) || (texts?.[c.id] ?? '').toLowerCase().includes(q.toLowerCase()))) {
            scores.set(c.id, 0.001);
        }
    }
    return scores;
}

export function queryTerms(query: string): string[] {
    const out = new Set<string>();
    for (const raw of query.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
        if (raw.length < 2) continue;
        out.add(raw);
        const st = stem(raw);
        if (st.length > 1) out.add(st);
    }
    return [...out];
}

export type SnippetSource = 'name' | 'charter' | 'digest' | 'tags' | 'chat';
export interface MatchSnippet {
    source: SnippetSource;
    text: string;
    terms: string[];
}

const SNIPPET_RADIUS = 80;

export function matchSnippet(card: AgentCard, query: string, recentText?: string): MatchSnippet | null {
    const terms = queryTerms(query);
    if (terms.length === 0) return null;
    const sources: Array<[SnippetSource, string]> = [
        ['name', card.name],
        ['charter', card.charter],
        ['digest', card.digest],
        ['tags', card.tags.join(', ')],
        ['chat', recentText ?? ''],
    ];
    let best: { source: SnippetSource; text: string; hit: number; count: number; terms: string[] } | null = null;
    for (const [source, text] of sources) {
        if (!text) continue;
        const lower = text.toLowerCase();
        let first = -1;
        const matched: string[] = [];
        for (const term of terms) {
            const at = lower.indexOf(term);
            if (at === -1) continue;
            matched.push(term);
            if (first === -1 || at < first) first = at;
        }
        const count = new Set(matched.map(stem)).size;
        if (count > 0 && (!best || count > best.count)) {
            best = { source, text, hit: first, count, terms: matched };
        }
    }
    if (!best) return null;
    const start = Math.max(0, best.hit - SNIPPET_RADIUS);
    const end = Math.min(best.text.length, best.hit + SNIPPET_RADIUS);
    let window = best.text.slice(start, end).replace(/\s+/g, ' ').trim();
    if (start > 0) window = '…' + window.replace(/^\S*\s/, '');
    if (end < best.text.length) window = window.replace(/\s\S*$/, '') + '…';
    return { source: best.source, text: window, terms: best.terms };
}

export function searchAgents(cards: AgentCard[], opts: SearchAgentsOptions = {}): AgentCard[] {
    const { query = '', facets = {}, isLive = stateIsLive, getHome, includeArchived = false, immortalOnly = false, texts } = opts;
    const labels = facets.project ? projectLabelMap(cards, getHome) : null;
    const searching = query.trim().length > 0;
    const scores = searching ? rankAgents(cards, query, texts) : null;
    const filtered = cards.filter((card) => {
        if (scores && !scores.has(card.id)) return false;
        if (immortalOnly && !searching && !card.immortal) return false;
        if (facets.state) {
            if (card.state !== facets.state) return false;
        } else if (card.state === 'archived' && !includeArchived && !searching) {
            return false;
        }
        if (facets.project && labels!.get(card.projectPath) !== facets.project) return false;
        return true;
    });
    return filtered.sort((a, b) => {
        if (scores) {
            const sa = scores.get(a.id) ?? 0;
            const sb = scores.get(b.id) ?? 0;
            if (sa !== sb) return sb - sa;
        }
        const la = isLive(a) ? 0 : 1;
        const lb = isLive(b) ? 0 : 1;
        if (la !== lb) return la - lb;
        const ta = Date.parse(a.lastActiveAt) || 0;
        const tb = Date.parse(b.lastActiveAt) || 0;
        if (ta !== tb) return tb - ta;
        return a.name.localeCompare(b.name);
    });
}

export function projectFacets(cards: AgentCard[], getHome?: HomeResolver): string[] {
    const labels = projectLabelMap(cards, getHome);
    return Array.from(new Set(labels.values())).sort((a, b) => a.localeCompare(b));
}

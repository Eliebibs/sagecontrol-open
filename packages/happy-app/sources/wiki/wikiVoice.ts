import { allAgents, type AgentCard } from '@/agents/agentsStore';
import { readWikiFacet } from '@/wiki/wikiFacet';
import { wikiListRPC, wikiReadRPC, wikiSearchRPC } from '@/sync/ops';

export const VOICE_WIKI_MAX_HITS = 8;
export const VOICE_WIKI_HIT_CHARS = 200;
export const VOICE_WIKI_READ_CHARS = 4000;
export const VOICE_WIKI_MAX_FILES = 40;

export interface WikiCommandResult {
    ok: boolean;
    message: string;
    [key: string]: unknown;
}

const ok = (message: string, extra: Record<string, unknown> = {}): WikiCommandResult =>
    ({ ok: true, message, ...extra });
const fail = (message: string): WikiCommandResult => ({ ok: false, message });

function clip(text: string, max: number): { text: string; truncated: boolean } {
    if (text.length <= max) return { text, truncated: false };
    const cut = text.slice(0, max);
    const space = cut.lastIndexOf(' ');
    return { text: (space > max * 0.8 ? cut.slice(0, space) : cut).trimEnd() + '…', truncated: true };
}

function addressOf(card: AgentCard): { machineId: string; sessionId: string } | null {
    const sessionId = card.lineage?.[card.lineage.length - 1]?.sessionId;
    if (!sessionId || !card.machineId) return null;
    return { machineId: card.machineId, sessionId };
}

export function wikiAgents(): AgentCard[] {
    return allAgents().filter((c) => readWikiFacet(c) !== undefined);
}

export interface WikiResolveDeps {
    resolveAgent(options: { name?: string }, among: AgentCard[]): AgentCard | { error: string };
    focusedSessionId(): string | null;
    cardForSession(sessionId: string): AgentCard | null;
}

export function resolveWikiAgent(
    options: { agent?: string },
    deps: WikiResolveDeps,
): { card: AgentCard; address: { machineId: string; sessionId: string } } | { error: string } {
    const candidates = wikiAgents();
    if (candidates.length === 0) {
        return { error: 'No agent here keeps a wiki yet.' };
    }

    let card: AgentCard | null = null;
    const name = options.agent?.trim();
    if (name) {
        const resolved = deps.resolveAgent({ name }, candidates);
        if ('error' in resolved) {
            const roster = deps.resolveAgent({ name }, allAgents());
            if (!('error' in roster)) {
                return { error: `${roster.name || 'That agent'} does not keep a wiki.` };
            }
            return { error: resolved.error };
        }
        card = resolved;
    } else {
        const focused = deps.focusedSessionId();
        const owner = focused ? deps.cardForSession(focused) : null;
        if (owner && readWikiFacet(owner)) {
            card = owner;
        } else if (candidates.length === 1) {
            card = candidates[0];
        } else {
            const names = candidates.slice(0, 5).map((c) => c.name || 'Untitled').join(', ');
            return { error: `Which agent's wiki — ${names}?` };
        }
    }

    const address = addressOf(card);
    if (!address) return { error: `${card.name || 'That agent'} has no session to read its wiki through.` };
    return { card, address };
}

export interface WikiTransport {
    list: typeof wikiListRPC;
    read: typeof wikiReadRPC;
    search: typeof wikiSearchRPC;
}

const defaultTransport: WikiTransport = { list: wikiListRPC, read: wikiReadRPC, search: wikiSearchRPC };

export async function wikiSearchVoice(
    options: { query: string; agent?: string },
    deps: WikiResolveDeps,
    transport: WikiTransport = defaultTransport,
): Promise<WikiCommandResult> {
    const query = options.query?.trim() ?? '';
    if (query.length < 2) return fail('Give me at least two characters to search for.');

    const target = resolveWikiAgent(options, deps);
    if ('error' in target) return fail(target.error);
    const { card, address } = target;

    const result = await transport.search(address.machineId, address.sessionId, query);
    if (!result.ok) return fail(`Could not search ${card.name || 'that'} wiki: ${result.error ?? 'unknown error'}.`);

    const all = result.hits ?? [];
    if (all.length === 0) return ok(`Nothing in ${card.name || 'that'} wiki mentions "${query}".`, { hits: [] });

    const shown = all.slice(0, VOICE_WIKI_MAX_HITS);
    const hits = shown.map((h) => ({
        path: h.path,
        line: h.line,
        text: clip(h.text, VOICE_WIKI_HIT_CHARS).text,
    }));
    const more = all.length - shown.length;
    const truncated = more > 0 || result.truncated === true;
    const suffix = truncated
        ? ` Showing ${hits.length}${more > 0 ? ` of ${all.length}` : ''} — there is more.`
        : '';
    return ok(
        `${all.length} match${all.length === 1 ? '' : 'es'} for "${query}" in ${card.name || 'the'} wiki.${suffix}`,
        { agent: card.name, hits, truncated },
    );
}

export async function wikiReadVoice(
    options: { path: string; agent?: string },
    deps: WikiResolveDeps,
    transport: WikiTransport = defaultTransport,
): Promise<WikiCommandResult> {
    const path = options.path?.trim() ?? '';
    if (!path) return fail('Say which file to read.');

    const target = resolveWikiAgent(options, deps);
    if ('error' in target) return fail(target.error);
    const { card, address } = target;

    const result = await transport.read(address.machineId, address.sessionId, path);
    if (!result.ok) return fail(`Could not read ${path}: ${result.error ?? 'unknown error'}.`);

    const raw = result.content ?? '';
    const { text, truncated: clipped } = clip(raw, VOICE_WIKI_READ_CHARS);
    const truncated = clipped || result.truncated === true;
    return ok(
        truncated
            ? `${path} from ${card.name || 'the'} wiki — the first part; it is longer than this.`
            : `${path} from ${card.name || 'the'} wiki.`,
        { agent: card.name, path, content: text, truncated },
    );
}

export async function wikiListVoice(
    options: { agent?: string } = {},
    deps: WikiResolveDeps,
    transport: WikiTransport = defaultTransport,
): Promise<WikiCommandResult> {
    const target = resolveWikiAgent(options, deps);
    if ('error' in target) return fail(target.error);
    const { card, address } = target;

    const result = await transport.list(address.machineId, address.sessionId);
    if (!result.ok) return fail(`Could not list ${card.name || 'that'} wiki: ${result.error ?? 'unknown error'}.`);

    const all = result.files ?? [];
    if (all.length === 0) return ok(`${card.name || 'That'} wiki has no pages yet.`, { files: [] });

    const files = all.slice(0, VOICE_WIKI_MAX_FILES).map((f) => f.path);
    const truncated = files.length < all.length || result.truncated === true;
    return ok(
        truncated
            ? `${all.length} pages in ${card.name || 'the'} wiki; here are ${files.length}. Search it rather than listing it all.`
            : `${all.length} page${all.length === 1 ? '' : 's'} in ${card.name || 'the'} wiki.`,
        { agent: card.name, files, truncated },
    );
}

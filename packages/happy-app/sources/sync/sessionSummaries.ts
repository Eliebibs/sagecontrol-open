import type { StatusState } from '@/orbit/status';

export interface SessionSummary {
    id: string;
    name: string;
    path: string;
    homeDir: string | null;
    machineId: string;
    lastState: StatusState;
    activeAt: number;
}

export const SESSION_SUMMARY_LIMIT = 300;

const STATES: ReadonlySet<string> = new Set(['needsYou', 'working', 'readyUnread', 'ready', 'off']);

export function parseSessionSummaries(raw: string | undefined | null): Record<string, SessionSummary> {
    if (!raw) return {};
    let list: unknown;
    try { list = JSON.parse(raw); } catch { return {}; }
    if (!Array.isArray(list)) return {};
    const out: Record<string, SessionSummary> = {};
    for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const r = item as Record<string, unknown>;
        if (typeof r.id !== 'string' || typeof r.name !== 'string' || !STATES.has(r.lastState as string)) continue;
        out[r.id] = {
            id: r.id,
            name: r.name,
            path: typeof r.path === 'string' ? r.path : '',
            homeDir: typeof r.homeDir === 'string' ? r.homeDir : null,
            machineId: typeof r.machineId === 'string' ? r.machineId : '',
            lastState: r.lastState as StatusState,
            activeAt: typeof r.activeAt === 'number' ? r.activeAt : 0,
        };
    }
    return out;
}

export function serializeSessionSummaries(summaries: SessionSummary[]): string {
    return JSON.stringify(
        [...summaries].sort((a, b) => b.activeAt - a.activeAt).slice(0, SESSION_SUMMARY_LIMIT),
    );
}

export function summaryRowFacts(s: SessionSummary): { attention: 'blocked' | 'unread' | 'none'; active: boolean; thinking: boolean } {
    switch (s.lastState) {
        case 'needsYou': return { attention: 'blocked', active: true, thinking: false };
        case 'readyUnread': return { attention: 'unread', active: true, thinking: false };
        case 'working': return { attention: 'none', active: true, thinking: true };
        case 'ready': return { attention: 'none', active: true, thinking: false };
        default: return { attention: 'none', active: false, thinking: false };
    }
}

export function sameSummaries(a: SessionSummary[], b: SessionSummary[]): boolean {
    if (a.length !== b.length) return false;
    const byId = new Map(a.map((s) => [s.id, s]));
    return b.every((n) => {
        const o = byId.get(n.id);
        return !!o && o.name === n.name && o.path === n.path && o.homeDir === n.homeDir
            && o.machineId === n.machineId && o.lastState === n.lastState && o.activeAt === n.activeAt;
    });
}

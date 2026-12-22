import type { StatusState } from '@/orbit/status';
import { canSwipeAllow } from '@/phone/toolClass';

export interface FleetAgent {
    sessionId: string;
    tabId: string;
    tabLabel?: string;
    tabIndex?: number;
    leafId: string;
    name: string;
    projectPath: string;
    machineId: string;
    machineName: string;
    state: StatusState;
    lastActivity: number;
    fromCache?: boolean;
    unresolved?: boolean;
}

export interface FleetGroup {
    key: string;
    label: string;
    agents: FleetAgent[];
    needsYouCount: number;
    topState: StatusState;
}

const RANK: Record<StatusState, number> = { needsYou: 0, working: 1, readyUnread: 2, ready: 3, off: 4 };

export function stateRank(state: StatusState): number {
    return RANK[state];
}

export function deriveState(facts: { exists: boolean; blocked: boolean; unread: boolean; active: boolean; thinking: boolean }): StatusState {
    if (!facts.exists) return 'off';
    if (facts.blocked) return 'needsYou';
    if (facts.unread) return 'readyUnread';
    if (!facts.active) return 'off';
    if (facts.thinking) return 'working';
    return 'ready';
}

function segments(path: string): string[] {
    return path.split('/').filter(Boolean);
}

export function pathBasename(path: string): string {
    const segs = segments(path);
    return segs.length ? segs[segs.length - 1] : '';
}

export function formatAgo(ts: number, now: number): string {
    if (!ts) return '';
    const secs = Math.max(0, Math.round((now - ts) / 1000));
    if (secs < 60) return 'now';
    if (secs < 3600) return `${Math.floor(secs / 60)}m`;
    if (secs < 86400) return `${Math.floor(secs / 3600)}h`;
    return `${Math.floor(secs / 86400)}d`;
}

export function compareAgents(a: FleetAgent, b: FleetAgent): number {
    return RANK[a.state] - RANK[b.state] || b.lastActivity - a.lastActivity || a.name.localeCompare(b.name);
}

function topState(agents: FleetAgent[]): StatusState {
    return agents.reduce<StatusState>((best, a) => (RANK[a.state] < RANK[best] ? a.state : best), 'off');
}

export function groupFleet(agents: FleetAgent[], unknownLabel = 'Other'): FleetGroup[] {
    const byKey = new Map<string, FleetAgent[]>();
    for (const agent of agents) {
        const key = `${agent.machineId}|${agent.projectPath}`;
        const list = byKey.get(key);
        if (list) list.push(agent); else byKey.set(key, [agent]);
    }

    const baseOf = (list: FleetAgent[]) => pathBasename(list[0].projectPath) || unknownLabel;
    const byBase = new Map<string, string[]>();
    for (const [key, list] of byKey) {
        const base = baseOf(list);
        const keys = byBase.get(base);
        if (keys) keys.push(key); else byBase.set(base, [key]);
    }

    const groups: FleetGroup[] = [];
    for (const [key, list] of byKey) {
        const base = baseOf(list);
        const siblings = byBase.get(base) ?? [];
        let label = base;
        if (siblings.length > 1 && list[0].projectPath) {
            const machines = new Set(siblings.map((k) => byKey.get(k)![0].machineId));
            if (machines.size > 1) {
                label = `${base} · ${list[0].machineName}`;
            } else {
                const segs = segments(list[0].projectPath);
                label = segs.length > 1 ? `${segs[segs.length - 2]}/${base}` : base;
            }
        }
        const sorted = [...list].sort(compareAgents);
        groups.push({
            key,
            label,
            agents: sorted,
            needsYouCount: sorted.filter((a) => a.state === 'needsYou').length,
            topState: topState(sorted),
        });
    }

    const section = (g: FleetGroup) => (g.needsYouCount > 0 ? 0 : g.agents.some((a) => a.state === 'working') ? 1 : 2);
    return groups.sort((a, b) => section(a) - section(b) || a.label.localeCompare(b.label));
}

export interface FleetTabGroup {
    tabId: string;
    label: string;
    index: number;
    agents: FleetAgent[];
}

export function groupByTab(agents: FleetAgent[]): FleetTabGroup[] {
    const byTab = new Map<string, FleetTabGroup>();
    for (const agent of agents) {
        const existing = byTab.get(agent.tabId);
        if (existing) { existing.agents.push(agent); continue; }
        byTab.set(agent.tabId, { tabId: agent.tabId, label: agent.tabLabel ?? '', agents: [agent], index: agent.tabIndex ?? Number.MAX_SAFE_INTEGER });
    }
    return [...byTab.values()].sort((a, b) => a.index - b.index);
}

export function filterFleet(agents: FleetAgent[], query: string): FleetAgent[] {
    const q = query.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter((a) => a.name.toLowerCase().includes(q) || pathBasename(a.projectPath).toLowerCase().includes(q) || a.projectPath.toLowerCase().includes(q));
}

export function flatOrder(agents: FleetAgent[]): FleetAgent[] {
    return [...agents].sort(compareAgents);
}

export function rowActionFor(tool: string | null | undefined, toolInput: unknown): 'decide' | 'review' {
    let detail = '';
    try { detail = typeof toolInput === 'string' ? toolInput : JSON.stringify(toolInput) ?? ''; } catch { detail = ''; }
    return canSwipeAllow(tool, detail === '{}' || detail === 'null' ? '' : detail) ? 'decide' : 'review';
}

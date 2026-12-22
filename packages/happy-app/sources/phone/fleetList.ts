import type { StatusState } from '@/orbit/status';

export interface FleetRowInput {
    sessionId: string;
    tabId: string;
    leafId: string;
    name: string;
    project: string;
    attention: 'blocked' | 'unread' | 'none';
    active: boolean;
    thinking: boolean;
    updatedAt: number;
    fromCache?: boolean;
    unresolved?: boolean;
}

export interface FleetRow {
    sessionId: string;
    tabId: string;
    leafId: string;
    name: string;
    project: string;
    state: StatusState;
    updatedAt: number;
    fromCache?: boolean;
    unresolved?: boolean;
}

export function rowState(i: Pick<FleetRowInput, 'attention' | 'active' | 'thinking'>): StatusState {
    if (i.attention === 'blocked') return 'needsYou';
    if (i.attention === 'unread') return 'readyUnread';
    if (!i.active) return 'off';
    if (i.thinking) return 'working';
    return 'ready';
}

export function toRow(i: FleetRowInput): FleetRow {
    return {
        sessionId: i.sessionId,
        tabId: i.tabId,
        leafId: i.leafId,
        name: i.name,
        project: i.project,
        state: rowState(i),
        updatedAt: i.updatedAt,
        fromCache: i.fromCache,
        unresolved: i.unresolved,
    };
}

export function byRecency<R extends Pick<FleetRow, 'sessionId' | 'updatedAt'>>(rows: readonly R[]): R[] {
    return [...rows].sort((a, b) => b.updatedAt - a.updatedAt || a.sessionId.localeCompare(b.sessionId));
}

export function holdOrder<R extends Pick<FleetRow, 'sessionId' | 'updatedAt'>>(order: readonly string[], rows: readonly R[]): R[] {
    const place = new Map(order.map((id, i) => [id, i] as const));
    const known = rows.filter((r) => place.has(r.sessionId)).sort((a, b) => place.get(a.sessionId)! - place.get(b.sessionId)!);
    return [...byRecency(rows.filter((r) => !place.has(r.sessionId))), ...known];
}

export function rowSubtitle(project: string, status: string, age: string): string {
    return [project, status, age].filter(Boolean).join(' · ');
}

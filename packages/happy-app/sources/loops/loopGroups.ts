import { collectLeaves, type PaneNode } from '@/panes/paneTree';
import type { Loop } from './loopsStore';

export interface LoopSessionGroup {
    sessionId: string;
    agent: string;
    loops: Loop[];
    tabId?: string;
    leafId?: string;
}
export interface LoopTabGroup { key: string; label: string; sessions: LoopSessionGroup[] }

export interface LoopGroupTab {
    id: string;
    root: PaneNode | null;
    hiddenLeaves?: ReadonlyArray<{ leaf: { id: string; sessionId: string } }>;
}

export function sortLoops(loops: Loop[]): Loop[] {
    return [...loops].sort((a, b) => {
        const at = a.nextFireAt ? Date.parse(a.nextFireAt) : Infinity;
        const bt = b.nextFireAt ? Date.parse(b.nextFireAt) : Infinity;
        return at === bt ? a.name.localeCompare(b.name) : at - bt;
    });
}

export function groupLoops(
    loops: Loop[],
    tabs: readonly LoopGroupTab[],
    label: { agent: (sessionId: string) => string; tab: (tab: LoopGroupTab, index: number) => string },
): { tabGroups: LoopTabGroup[]; unassigned: LoopSessionGroup[] } {
    const bySession = new Map<string, Loop[]>();
    for (const loop of loops) {
        const list = bySession.get(loop.sessionId);
        if (list) list.push(loop);
        else bySession.set(loop.sessionId, [loop]);
    }

    const assigned = new Set<string>();
    const tabGroups: LoopTabGroup[] = [];
    tabs.forEach((tab, index) => {
        const seen = new Set<string>();
        const sessions: LoopSessionGroup[] = [];
        const leaves = [
            ...collectLeaves(tab.root),
            ...(tab.hiddenLeaves ?? []).map((h) => h.leaf),
        ];
        for (const leaf of leaves) {
            const sid = leaf.sessionId;
            if (!sid || seen.has(sid)) continue;
            seen.add(sid);
            const sessionLoops = bySession.get(sid);
            if (!sessionLoops || sessionLoops.length === 0) continue;
            assigned.add(sid);
            sessions.push({ sessionId: sid, agent: label.agent(sid), loops: sortLoops(sessionLoops), tabId: tab.id, leafId: leaf.id });
        }
        if (sessions.length > 0) tabGroups.push({ key: tab.id, label: label.tab(tab, index), sessions });
    });

    const unassigned: LoopSessionGroup[] = [];
    for (const [sid, sessionLoops] of bySession) {
        if (assigned.has(sid)) continue;
        unassigned.push({ sessionId: sid, agent: label.agent(sid), loops: sortLoops(sessionLoops) });
    }
    unassigned.sort((a, b) => a.agent.localeCompare(b.agent));

    return { tabGroups, unassigned };
}

export type Attention = 'blocked' | 'unread' | 'none';

export interface SnapshotLoop {
    id: string;
    name: string;
    state: string;
    fireCount: number;
}

export interface SnapshotPane {
    leafId: string;
    sessionId: string;
    paneNumber: number;
    name: string;
    attention: Attention;
    loops: SnapshotLoop[];
    charter: string | null;
}

export interface SnapshotTab {
    tabId: string;
    tabNumber: number;
    name: string;
    active: boolean;
    focusedLeafId: string | null;
    panes: SnapshotPane[];
}

export type WorkspaceSnapshot = SnapshotTab[];

export interface FocusTarget {
    leafId: string;
    sessionId: string;
    hint: string;
}

export function focusTargetFrom(snapshot: WorkspaceSnapshot): FocusTarget | null {
    const tab = snapshot.find((t) => t.active);
    if (!tab) return null;
    const pane = tab.panes.find((p) => p.leafId === tab.focusedLeafId) ?? tab.panes[0];
    if (!pane) return null;
    return {
        leafId: pane.leafId,
        sessionId: pane.sessionId,
        hint: `User is now looking at tab ${tab.tabNumber} ('${tab.name}'), `
            + `pane ${pane.paneNumber} ('${pane.name}')`,
    };
}

function charterKey(charter: string | null): string {
    if (!charter) return '';
    return charter.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function charterLine(tabNumber: number, before: SnapshotPane, pane: SnapshotPane): string | null {
    const key = charterKey(pane.charter);
    if (!key) return null;
    if (key === charterKey(before.charter)) return null;
    return `Pane ${pane.paneNumber} in tab ${tabNumber} ('${pane.name}') now owns: ${pane.charter}`;
}

function attentionLine(tabNumber: number, pane: SnapshotPane): string | null {
    switch (pane.attention) {
        case 'blocked':
            return `Pane ${pane.paneNumber} in tab ${tabNumber} ('${pane.name}') is blocked, waiting on you`;
        case 'unread':
            return `Pane ${pane.paneNumber} in tab ${tabNumber} ('${pane.name}') finished — output to review`;
        case 'none':
            return `Pane ${pane.paneNumber} in tab ${tabNumber} ('${pane.name}') no longer needs attention`;
        default:
            return null;
    }
}

export function diffWorkspace(prev: WorkspaceSnapshot, next: WorkspaceSnapshot): string[] {
    const lines: string[] = [];

    const prevTabs = new Map(prev.map((t) => [t.tabId, t]));
    const nextTabs = new Map(next.map((t) => [t.tabId, t]));

    for (const t of next) {
        if (!prevTabs.has(t.tabId)) lines.push(`Tab ${t.tabNumber} '${t.name}' added`);
    }
    for (const t of prev) {
        if (!nextTabs.has(t.tabId)) lines.push(`Tab '${t.name}' closed`);
    }
    for (const t of next) {
        const p = prevTabs.get(t.tabId);
        if (p && p.name !== t.name) lines.push(`Tab ${t.tabNumber} renamed to '${t.name}'`);
    }

    {
        const survivors = next.filter((t) => prevTabs.has(t.tabId));
        const sameSet = survivors.length === next.length && next.length === prev.length;
        const moved = sameSet
            ? survivors.filter((t) => prevTabs.get(t.tabId)!.tabNumber !== t.tabNumber)
            : [];
        if (moved.length > 0) {
            lines.push(
                'Tabs were reordered — the numbers have changed. They are now: '
                + next.map((t) => `${t.tabNumber} '${t.name}'`).join(', '),
            );
        }
    }

    interface Placed { tab: SnapshotTab; pane: SnapshotPane; }
    const prevPanes = new Map<string, Placed>();
    const nextPanes = new Map<string, Placed>();
    for (const t of prev) for (const pane of t.panes) prevPanes.set(pane.leafId, { tab: t, pane });
    for (const t of next) for (const pane of t.panes) nextPanes.set(pane.leafId, { tab: t, pane });

    for (const [leafId, { tab, pane }] of nextPanes) {
        const before = prevPanes.get(leafId);
        if (!before) {
            if (prevTabs.has(tab.tabId)) {
                lines.push(`Pane ${pane.paneNumber} ('${pane.name}') added to tab ${tab.tabNumber} '${tab.name}'`);
            }
            continue;
        }
        if (before.tab.tabId !== tab.tabId) {
            lines.push(`Agent '${pane.name}' moved to tab ${tab.tabNumber}, pane ${pane.paneNumber}`);
        }
        if (before.pane.name !== pane.name) {
            lines.push(`Pane ${pane.paneNumber} in tab ${tab.tabNumber} renamed to '${pane.name}'`);
        }
        if (before.pane.attention !== pane.attention) {
            const line = attentionLine(tab.tabNumber, pane);
            if (line) lines.push(line);
        }
        {
            const line = charterLine(tab.tabNumber, before.pane, pane);
            if (line) lines.push(line);
        }
        {
            const beforeLoops = new Map(before.pane.loops.map((l) => [l.id, l]));
            for (const l of pane.loops) {
                const bl = beforeLoops.get(l.id);
                if (!bl) { lines.push(`The '${pane.name}' agent's loop '${l.name}' is armed`); continue; }
                if (l.fireCount > bl.fireCount) lines.push(`The '${pane.name}' agent's loop '${l.name}' fired`);
                if (l.state !== bl.state) {
                    if (l.state === 'exhausted') lines.push(`Loop '${l.name}' is exhausted`);
                    else if (l.state === 'paused') lines.push(`Loop '${l.name}' is paused`);
                    else if (l.state === 'armed') lines.push(`Loop '${l.name}' resumed`);
                }
            }
            const nextIds = new Set(pane.loops.map((l) => l.id));
            for (const bl of before.pane.loops) {
                if (!nextIds.has(bl.id)) lines.push(`Loop '${bl.name}' was cancelled`);
            }
        }
    }

    for (const [leafId, { tab, pane }] of prevPanes) {
        if (!nextPanes.has(leafId) && nextTabs.has(tab.tabId)) {
            lines.push(`Pane ('${pane.name}') closed in tab ${tab.tabNumber} '${tab.name}'`);
        }
    }

    return lines;
}

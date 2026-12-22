import { paneAttention, focusSession } from '@/panes/commands';
import { collectLeaves } from '@/panes/paneTree';
import { usePanesStore } from '@/panes/panesStore';
import { storage } from '@/sync/storage';
import { sessionAbort } from '@/sync/ops';

export function focusedSessionId(): string | null {
    const { tabs, activeTabId } = usePanesStore.getState();
    const tab = tabs.find((candidate) => candidate.id === activeTabId) ?? tabs[0];
    if (!tab) return null;
    const leaves = collectLeaves(tab.root);
    const leaf = leaves.find((candidate) => candidate.id === tab.focusedLeafId) ?? leaves[0];
    return leaf?.sessionId || null;
}

export function needsYouSessionIds(): string[] {
    const { sessions } = storage.getState();
    const blocked: string[] = [];
    const unread: string[] = [];
    for (const tab of usePanesStore.getState().tabs) {
        for (const leaf of collectLeaves(tab.root)) {
            if (!leaf.sessionId) continue;
            const attention = paneAttention(leaf.sessionId);
            if (attention === 'blocked') blocked.push(leaf.sessionId);
            else if (attention === 'unread') unread.push(leaf.sessionId);
        }
    }
    const newest = (a: string, b: string) => (sessions[b]?.updatedAt ?? 0) - (sessions[a]?.updatedAt ?? 0);
    return [...blocked.sort(newest), ...unread.sort(newest)];
}

export function jumpToNextDecision(): boolean {
    const [first] = needsYouSessionIds();
    if (!first) return false;
    focusSession(first);
    return true;
}

export async function stopFocusedAgent(): Promise<boolean> {
    const sessionId = focusedSessionId();
    if (!sessionId || !storage.getState().sessions[sessionId]?.thinking) return false;
    try {
        await sessionAbort(sessionId);
        return true;
    } catch {
        return false;
    }
}

import { storage } from '@/sync/storage';
import type { StatusState } from '@/orbit/status';
import { deriveState } from '@/fleet/fleetModel';
import { collectLeaves } from '@/panes/paneTree';
import type { Tab } from '@/panes/panesStore';

export function useAgentState(sessionId: string | null | undefined): StatusState {
    return storage((s) => {
        if (!sessionId) return 'off' as StatusState;
        const session = s.sessions[sessionId];
        return deriveState({
            exists: !!session,
            blocked: Object.keys(session?.agentState?.requests ?? {}).length > 0,
            unread: s.unreadSessionIds.has(sessionId),
            active: !!session?.active,
            thinking: !!session?.thinking,
        });
    });
}

const RANK: Record<StatusState, number> = { needsYou: 0, working: 1, readyUnread: 2, ready: 3, off: 4 };

function strongest(s: ReturnType<typeof storage.getState>, sessionIds: readonly string[]): StatusState {
    let best: StatusState = 'off';
    for (const id of sessionIds) {
        if (!id) continue;
        const session = s.sessions[id];
        const state = deriveState({
            exists: !!session,
            blocked: Object.keys(session?.agentState?.requests ?? {}).length > 0,
            unread: s.unreadSessionIds.has(id),
            active: !!session?.active,
            thinking: !!session?.thinking,
        });
        if (RANK[state] < RANK[best]) best = state;
    }
    return best;
}

export function useSpaceState(tab: Tab): StatusState {
    return storage((s) => strongest(s, collectLeaves(tab.root).map((leaf) => leaf.sessionId)));
}

export function useSessionsState(sessionIds: readonly string[]): StatusState {
    return storage((s) => strongest(s, sessionIds));
}

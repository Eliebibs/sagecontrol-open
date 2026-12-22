import { storage } from '@/sync/storage';
import type { StatusState } from '@/orbit/status';
import { deriveState } from './fleetModel';

export function fleetStateOf(sessionId: string): StatusState {
    const st = storage.getState();
    const session = st.sessions[sessionId];
    return deriveState({
        exists: !!session,
        blocked: Object.keys(session?.agentState?.requests ?? {}).length > 0,
        unread: st.unreadSessionIds.has(sessionId),
        active: !!session?.active,
        thinking: !!session?.thinking,
    });
}

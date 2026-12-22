import { storage } from '@/sync/storage';

import { attentionOf, type Attention } from './commands';

export function usePaneAttention(sessionId: string | null | undefined): Attention {
    return storage((s) => {
        if (!sessionId) return 'none' as Attention;
        const session = s.sessions[sessionId];
        const blocked = Object.keys(session?.agentState?.requests ?? {}).length > 0;
        return attentionOf(blocked ? 'waiting-for-you' : 'idle', s.unreadSessionIds.has(sessionId));
    });
}

import { storage } from '@/sync/storage';
import { projectLabel } from '@/agents/agentSearch';
import { agentRowIdentity } from '@/components/fleetAttention';
import { paneAttention, type Attention } from './commands';

export type SessionsMap = ReturnType<typeof storage.getState>['sessions'];

export function agentIdentity(sessions: SessionsMap, sessionId: string): { name: string; project: string } {
    const meta = sessions[sessionId]?.metadata;
    return agentRowIdentity({
        summary: meta?.summary?.text,
        project: meta?.path ? projectLabel(meta.path, meta.homeDir ?? undefined) : '',
    });
}

export function agentDotKind(sessions: SessionsMap, sessionId: string): Attention | 'working' {
    const attention = paneAttention(sessionId);
    if (attention !== 'none') return attention;
    const session = sessions[sessionId];
    if (session?.active && session.thinking) return 'working';
    return 'none';
}

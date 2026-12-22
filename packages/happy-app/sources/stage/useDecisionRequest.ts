import * as React from 'react';
import { storage } from '@/sync/storage';

export interface PendingRequest {
    id: string;
    tool: string;
    arguments: unknown;
    createdAt: number;
}

export interface PendingDecision {
    request: PendingRequest;
    count: number;
}

export function usePendingDecision(sessionId: string): PendingDecision | null {
    const requests = storage((s) => s.sessions[sessionId]?.agentState?.requests);
    return React.useMemo(() => {
        const entries = Object.entries(requests ?? {});
        if (entries.length === 0) return null;
        entries.sort((a, b) => (a[1].createdAt ?? 0) - (b[1].createdAt ?? 0) || (a[0] < b[0] ? -1 : 1));
        const [id, r] = entries[0];
        return { request: { id, tool: r.tool, arguments: r.arguments, createdAt: r.createdAt ?? 0 }, count: entries.length };
    }, [requests]);
}

export function useDecisionOwnerId(sessionId: string): string | null {
    return usePendingDecision(sessionId)?.request.id ?? null;
}

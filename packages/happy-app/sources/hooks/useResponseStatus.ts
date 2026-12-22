import { useEffect, useMemo, useState } from 'react';
import { useUnistyles } from 'react-native-unistyles';
import { storage } from '@/sync/storage';
import type { Session } from '@/sync/storageTypes';
import { apiSocket } from '@/sync/apiSocket';
import { explainFailure, type FailureExplanation } from '@/sync/explainFailure';
import { pendingResponseSince } from '@/utils/pendingResponse';

export const RESPONSE_DELAY_NOTICE_MS = 30_000;

export function useSilenceExplanation(session: Session): FailureExplanation {
    const machineId = session.metadata?.machineId;
    const machineOffline = storage(state => (machineId ? state.machines[machineId]?.active === false : false));
    const [socketStatus, setSocketStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error' | null>(null);
    useEffect(() => {
        const off = apiSocket.onStatusChange(setSocketStatus);
        return () => { off(); };
    }, []);
    const usageLimits = session.agentState?.usageLimits;
    return useMemo(() => explainFailure({
        usageLimits,
        presence: session.presence,
        machineOffline,
        socketStatus,
    }), [usageLimits, session.presence, machineOffline, socketStatus]);
}

export function useResponseStatus(session: Session) {
    const { theme } = useUnistyles();
    const selectPending = useMemo(() => {
        let previous: ReturnType<typeof storage.getState>['sessionMessages'][string]['messages'] | undefined;
        let result: number | null = null;
        return (state: ReturnType<typeof storage.getState>) => {
            const messages = state.sessionMessages[session.id]?.messages;
            if (messages !== previous) {
                previous = messages;
                result = pendingResponseSince(messages);
            }
            return result;
        };
    }, [session.id]);
    const since = storage(selectPending);
    const explanation = useSilenceExplanation(session);
    const [dismissed, setDismissed] = useState<number | null>(null);
    const hasPermissions = Object.keys(session.agentState?.requests ?? {}).length > 0;
    const waiting = since !== null && since !== dismissed && !session.thinking && !hasPermissions
        && !(session.agentState?.pendingMessages && session.agentState.pendingMessages > 0);
    const [, tick] = useState(0);
    useEffect(() => {
        if (!waiting || since === null) return;
        const remaining = since + RESPONSE_DELAY_NOTICE_MS - Date.now();
        if (remaining <= 0) return;
        const timer = setTimeout(() => tick(value => value + 1), remaining);
        return () => clearTimeout(timer);
    }, [waiting, since]);
    const delayed = waiting && since !== null && Date.now() - since >= RESPONSE_DELAY_NOTICE_MS;
    const color = delayed ? theme.colors.warning : theme.colors.textSecondary;
    return {
        delayed,
        explanation,
        dismiss: () => setDismissed(since),
        connectionStatus: waiting ? {
            text: explanation.cause !== 'unknown' ? explanation.short
                : delayed ? 'no response yet' : 'waiting for agent',
            color,
            dotColor: color,
            isPulsing: !delayed,
        } : null,
    };
}

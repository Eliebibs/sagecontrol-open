import type { AgentAlert } from '@slopus/happy-wire';

import { agentsStore, type AgentCard } from './agentsStore';
import { useShallow } from 'zustand/react/shallow';
import { findCardForSession, sessionOwners } from './sessionCard';

export function alertsForSession(cards: AgentCard[], sessionId: string): AgentAlert[] {
    const card = findCardForSession(cards, sessionId);
    if (!card?.alerts?.length) return [];
    return card.alerts
        .filter((a) => a.sessionId === sessionId)
        .sort((a, b) => {
            const ta = Date.parse(a.createdAt) || 0;
            const tb = Date.parse(b.createdAt) || 0;
            if (ta !== tb) return tb - ta;
            return a.id.localeCompare(b.id);
        });
}

export function useSessionAlerts(sessionId: string): AgentAlert[] {
    return agentsStore(useShallow((s) => alertsForSession(sessionOwners(s.cards, sessionId), sessionId)));
}

export function activeAlerts(alerts: AgentAlert[], dismissedIds: readonly string[]): AgentAlert[] {
    if (dismissedIds.length === 0) return alerts;
    const dismissed = new Set(dismissedIds);
    return alerts.filter((a) => !dismissed.has(a.id));
}

import { useShallow } from 'zustand/react/shallow';

import { agentsStore, type AgentCard } from '@/agents/agentsStore';
import { cardOwnsSession, sessionOwners } from '@/agents/sessionCard';

export interface SessionBackground {
    cardId: string;
    agentName: string;
    machineId: string;
    enabled: boolean;
    homeTabName: string | null;
}

export function findSessionBackground(cards: AgentCard[], sessionId: string): SessionBackground | null {
    if (!sessionId) return null;
    for (const card of cards) {
        if (!cardOwnsSession(card, sessionId)) continue;
        return {
            cardId: card.id,
            agentName: card.name,
            machineId: card.machineId,
            enabled: Boolean(card.background),
            homeTabName: card.background?.homeTabName ?? null,
        };
    }
    return null;
}

export function useSessionBackground(sessionId: string): SessionBackground | null {
    return agentsStore(useShallow((s) => findSessionBackground(sessionOwners(s.cards, sessionId), sessionId)));
}

export interface SessionImmortal {
    cardId: string;
    agentName: string;
    machineId: string;
    enabled: boolean;
    status: 'pending' | 'ready' | null;
    gaveUp: boolean;
    lastError: string | null;
}

export function findSessionImmortal(cards: AgentCard[], sessionId: string): SessionImmortal | null {
    if (!sessionId) return null;
    for (const card of cards) {
        if (!cardOwnsSession(card, sessionId)) continue;
        return {
            cardId: card.id,
            agentName: card.name,
            machineId: card.machineId,
            enabled: Boolean(card.immortal),
            status: card.immortal?.status ?? null,
            gaveUp: Boolean(card.immortal?.gaveUpAt),
            lastError: card.immortal?.lastError ?? null,
        };
    }
    return null;
}

export function useSessionImmortal(sessionId: string): SessionImmortal | null {
    return agentsStore(useShallow((s) => findSessionImmortal(sessionOwners(s.cards, sessionId), sessionId)));
}

export function sessionImmortal(sessionId: string): SessionImmortal | null {
    return findSessionImmortal(sessionOwners(agentsStore.getState().cards, sessionId), sessionId);
}

if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).__sageImmortal = {
        forSession: (sessionId: string) => sessionImmortal(sessionId),
    };
}

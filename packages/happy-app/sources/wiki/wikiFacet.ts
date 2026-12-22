import { useShallow } from 'zustand/react/shallow';

import { agentsStore, type AgentCard } from '@/agents/agentsStore';
import { cardOwnsSession, sessionOwners } from '@/agents/sessionCard';

export interface AgentWikiFacet {
    path: string;
    registeredAt: number;
    updatedAt: number;
}

export interface SessionWiki extends AgentWikiFacet {
    cardId: string;
    agentName: string;
    machineId: string;
}

export function readWikiFacet(card: AgentCard | undefined | null): AgentWikiFacet | undefined {
    if (!card) return undefined;
    const raw = (card as { wiki?: unknown }).wiki;
    if (!raw || typeof raw !== 'object') return undefined;
    const { path, registeredAt, updatedAt } = raw as Record<string, unknown>;
    if (typeof path !== 'string' || path.length === 0) return undefined;
    return {
        path,
        registeredAt: typeof registeredAt === 'number' ? registeredAt : 0,
        updatedAt: typeof updatedAt === 'number' ? updatedAt : 0,
    };
}

export function findSessionWiki(cards: AgentCard[], sessionId: string): SessionWiki | null {
    if (!sessionId) return null;
    for (const card of cards) {
        if (!cardOwnsSession(card, sessionId)) continue;
        const facet = readWikiFacet(card);
        if (!facet) continue;
        return {
            ...facet,
            cardId: card.id,
            agentName: card.name,
            machineId: card.machineId,
        };
    }
    return null;
}

export function sessionWiki(sessionId: string): SessionWiki | null {
    return findSessionWiki(sessionOwners(agentsStore.getState().cards, sessionId), sessionId);
}

export function useSessionWiki(sessionId: string): SessionWiki | null {
    return agentsStore(useShallow((s) => findSessionWiki(sessionOwners(s.cards, sessionId), sessionId)));
}

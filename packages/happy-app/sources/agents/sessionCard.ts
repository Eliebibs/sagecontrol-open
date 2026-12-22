import { agentsStore, roster, type AgentCard } from '@/agents/agentsStore';
import { charterFirstLine } from '@/agents/agentSearch';

export function cardOwnsSession(card: AgentCard, sessionId: string): boolean {
    if (!sessionId) return false;
    return Boolean(card.lineage?.some((ep) => ep.sessionId === sessionId));
}

export function findCardForSession(cards: AgentCard[], sessionId: string): AgentCard | null {
    if (!sessionId) return null;
    return cards.find((card) => cardOwnsSession(card, sessionId)) ?? null;
}

const byRegistry = new WeakMap<Record<string, AgentCard>, Map<string, AgentCard[]>>();
const noOwners: AgentCard[] = [];

export function sessionOwners(cards: Record<string, AgentCard>, sessionId: string): AgentCard[] {
    if (!sessionId) return noOwners;
    let index = byRegistry.get(cards);
    if (!index) {
        index = new Map();
        for (const card of roster(cards)) {
            for (const episode of card.lineage ?? []) {
                const owners = index.get(episode.sessionId);
                if (!owners) index.set(episode.sessionId, [card]);
                else if (owners[owners.length - 1] !== card) owners.push(card);
            }
        }
        byRegistry.set(cards, index);
    }
    return index.get(sessionId) ?? noOwners;
}

export function cardForSession(sessionId: string): AgentCard | null {
    return sessionOwners(agentsStore.getState().cards, sessionId)[0] ?? null;
}

const DIGEST_CAP = 200;

function firstLineCapped(text: string, cap: number): string {
    const line = charterFirstLine(text);
    if (line.length <= cap) return line;
    return line.slice(0, cap).trimEnd() + '…';
}

export function charterForCard(card: AgentCard | null | undefined): string | null {
    if (!card) return null;
    const charter = charterFirstLine(card.charter ?? '');
    if (charter) return charter;
    const digest = firstLineCapped(card.digest ?? '', DIGEST_CAP);
    return digest || null;
}

export function sessionCharter(sessionId: string): string | null {
    return charterForCard(cardForSession(sessionId));
}

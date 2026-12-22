import { create } from 'zustand';
import equal from 'fast-deep-equal';
import type { AgentCard } from '@slopus/happy-wire';

export type {
    AgentCard,
    AgentState,
    AgentProvider,
    AgentBirth,
    AgentLineageEntry,
} from '@slopus/happy-wire';

interface AgentsState {
    cards: Record<string, AgentCard>;
    setMachineAgents(machineId: string, cards: AgentCard[]): void;
    upsertAgent(card: AgentCard): void;
    removeAgent(id: string): void;
    injectFixture(cards: AgentCard[]): void;
    reset(): void;
}

export const agentsStore = create<AgentsState>()((set) => ({
    cards: {},
    setMachineAgents: (machineId, incoming) => set((s) => {
        const cards: Record<string, AgentCard> = {};
        for (const [id, card] of Object.entries(s.cards)) {
            if (card.machineId !== machineId) cards[id] = card;
        }
        for (const card of incoming) {
            const existing = s.cards[card.id];
            cards[card.id] = existing && equal(existing, card) ? existing : card;
        }
        if (Object.keys(cards).length === Object.keys(s.cards).length
            && Object.keys(cards).every((id) => cards[id] === s.cards[id])) return s;
        return { cards };
    }),
    upsertAgent: (card) => set((s) => ({ cards: { ...s.cards, [card.id]: card } })),
    removeAgent: (id) => set((s) => {
        if (!s.cards[id]) return s;
        const cards = { ...s.cards };
        delete cards[id];
        return { cards };
    }),
    injectFixture: (incoming) => set((s) => {
        const cards = { ...s.cards };
        for (const card of incoming) cards[card.id] = card;
        return { cards };
    }),
    reset: () => set({ cards: {} }),
}));

export function allAgents(): AgentCard[] {
    return Object.values(agentsStore.getState().cards);
}

export function agentById(id: string): AgentCard | undefined {
    return agentsStore.getState().cards[id];
}

const rosters = new WeakMap<AgentsState['cards'], AgentCard[]>();

export function roster(cards: AgentsState['cards']): AgentCard[] {
    let list = rosters.get(cards);
    if (!list) {
        list = Object.values(cards);
        rosters.set(cards, list);
    }
    return list;
}

export function useAllAgents(): AgentCard[] {
    return agentsStore((s) => roster(s.cards));
}

if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).__sageAgents = agentsStore;
}

import type { AgentCard } from '@slopus/happy-wire';

export const RELAY_STATE_BUDGET_BYTES = 520_000;
export const RELAY_AGENTS_BUDGET_BYTES = 450_000;

export function agentsBudgetBeside(...others: unknown[]): number {
    const used = others.reduce<number>((sum, other) => sum + JSON.stringify(other ?? null).length, 0);
    return Math.max(0, RELAY_STATE_BUDGET_BYTES - used);
}

const COMPACT_LINE = 160;

function firstLine(text: string, cap: number): string {
    const line = (text.split('\n').find((l) => l.trim()) ?? '').trim();
    return line.length > cap ? `${line.slice(0, cap - 1)}…` : line;
}

export function compactCard(card: AgentCard): AgentCard {
    return {
        ...card,
        charter: firstLine(card.charter, COMPACT_LINE),
        digest: firstLine(card.digest, COMPACT_LINE),
        alerts: undefined,
        tags: [],
        filesTouched: [],
        lineage: card.lineage.slice(-1),
    };
}

export function minimalCard(card: AgentCard): AgentCard {
    return {
        id: card.id,
        name: card.name,
        charter: '',
        digest: '',
        machineId: card.machineId,
        projectPath: card.projectPath,
        provider: card.provider,
        lineage: card.lineage.slice(-1),
        filesTouched: [],
        lastActiveAt: card.lastActiveAt,
        state: card.state,
        tags: [],
    };
}

function mustStayFull(card: AgentCard): boolean {
    return card.state === 'active' || !!card.background || !!card.immortal || !!card.workspace;
}

export function budgetAgentsForRelay(cards: AgentCard[], budgetBytes = RELAY_AGENTS_BUDGET_BYTES): AgentCard[] {
    const size = (c: AgentCard) => JSON.stringify(c).length + 1;
    let total = cards.reduce((sum, c) => sum + size(c), 0);
    if (total <= budgetBytes) return cards;

    const out: (AgentCard | null)[] = cards.slice();
    const order = cards
        .map((card, index) => ({ card, index }))
        .filter(({ card }) => !mustStayFull(card))
        .sort((a, b) => a.card.lastActiveAt.localeCompare(b.card.lastActiveAt));
    for (const step of [compactCard, minimalCard, () => null]) {
        for (const { card, index } of order) {
            if (total <= budgetBytes) break;
            const current = out[index];
            if (!current) continue;
            const next = step(card);
            total -= size(current) - (next ? size(next) : 0);
            out[index] = next;
        }
    }
    return out.filter((card): card is AgentCard => card !== null);
}

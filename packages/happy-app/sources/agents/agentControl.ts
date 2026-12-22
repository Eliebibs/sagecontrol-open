import { agentReviveRPC, agentArchiveRPC, agentSetImmortalRPC, agentSetBackgroundRPC } from '@/sync/ops';
import { sync } from '@/sync/sync';
import { storage } from '@/sync/storage';
import { usePanesStore } from '@/panes/panesStore';
import { focusSession } from '@/panes/commands';

import { agentsStore, type AgentCard, type AgentProvider } from './agentsStore';
import { liveEpisodeSessionId } from './agentFormat';
import { switchProviderInPlace } from '@/panes/provider-switch';

export interface ReviveOutcome {
    ok: boolean;
    sessionId?: string;
    birth?: 'resume' | 'rebirth';
    error?: string;
}

export async function reviveAgentCard(
    card: AgentCard,
    opts: { provider?: AgentProvider; targetTabId?: string } = {},
): Promise<ReviveOutcome> {
    const providerArg = opts.provider && opts.provider !== card.provider ? opts.provider : undefined;

    let result: ReviveOutcome;
    const existingSessionId = card.lineage.at(-1)?.sessionId;
    if (existingSessionId && (providerArg === 'claude' || providerArg === 'codex') && (card.provider === 'claude' || card.provider === 'codex')) {
        try {
            result = { ok: true, sessionId: await switchProviderInPlace(card.machineId, existingSessionId, providerArg), birth: 'rebirth' };
        } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : 'Provider switch failed' };
        }
    } else {
        result = await agentReviveRPC(card.machineId, card.id, providerArg);
    }
    if (!result.ok || !result.sessionId) {
        return { ok: false, error: result.error ?? 'Revive failed' };
    }

    const store = usePanesStore.getState();
    store.claimSession(result.sessionId);
    try {
        await sync.refreshSessions();
    } catch {
    }

    const targetTabId = opts.targetTabId;
    if (targetTabId && targetTabId !== '__new__' && store.tabs.some((t) => t.id === targetTabId)) {
        usePanesStore.getState().addPaneToTab(targetTabId, result.sessionId);
    } else {
        usePanesStore.getState().newTab(result.sessionId);
    }

    focusSession(result.sessionId);

    agentsStore.getState().upsertAgent({
        ...card,
        state: 'active',
        provider: opts.provider ?? card.provider,
        lastActiveAt: new Date().toISOString(),
    });

    return { ok: true, sessionId: result.sessionId, birth: result.birth };
}

export async function archiveAgentCard(card: AgentCard): Promise<{ ok: boolean; error?: string }> {
    const prev = agentsStore.getState().cards[card.id] ?? card;
    agentsStore.getState().upsertAgent({ ...card, state: 'archived' });
    const result = await agentArchiveRPC(card.machineId, card.id);
    if (!result.ok) {
        console.warn('[agents] archive rejected', card.id, result.error);
        const machine = storage.getState().machines[card.machineId];
        if (machine?.active) {
            agentsStore.getState().upsertAgent(prev);
        }
    }
    return result;
}

export async function setAgentImmortal(
    card: AgentCard,
    enabled: boolean,
): Promise<{ ok: boolean; error?: string }> {
    const prev = agentsStore.getState().cards[card.id] ?? card;
    agentsStore.getState().upsertAgent({
        ...card,
        immortal: enabled
            ? { enabledAt: Date.now(), status: 'pending', reviveAttempts: 0, gaveUpAt: null, lastError: null }
            : undefined,
    });
    const result = await agentSetImmortalRPC(card.machineId, card.id, enabled);
    if (!result.ok) {
        console.warn('[agents] immortal toggle rejected', card.id, result.error);
        const machine = storage.getState().machines[card.machineId];
        if (machine?.active) {
            agentsStore.getState().upsertAgent(prev);
        }
    }
    return result;
}

export async function setAgentImmortalById(
    cardId: string,
    machineId: string,
    enabled: boolean,
): Promise<{ ok: boolean; error?: string }> {
    const card = agentsStore.getState().cards[cardId];
    if (card) return setAgentImmortal(card, enabled);

    return agentSetImmortalRPC(machineId, cardId, enabled);
}

export async function setAgentBackground(
    card: AgentCard,
    enabled: boolean,
): Promise<{ ok: boolean; error?: string }> {
    let home: { tabId: string; tabName: string | null } | null = null;
    if (enabled) {
        const liveSessionId = liveEpisodeSessionId(card);
        if (liveSessionId) {
            home = usePanesStore.getState().detachSessionPane(liveSessionId);
        }
    }

    const prev = agentsStore.getState().cards[card.id] ?? card;
    agentsStore.getState().upsertAgent({
        ...card,
        background: enabled
            ? { backgroundedAt: Date.now(), homeTabId: home?.tabId ?? null, homeTabName: home?.tabName ?? null }
            : undefined,
    });

    const result = await agentSetBackgroundRPC(card.machineId, card.id, enabled, home ?? undefined);
    if (!result.ok) {
        console.warn('[agents] background toggle rejected', card.id, result.error);
        const machine = storage.getState().machines[card.machineId];
        if (machine?.active) {
            agentsStore.getState().upsertAgent(prev);
        }
    }
    return result;
}

export async function restoreAgentToTab(
    card: AgentCard,
    target: { tabId: string } | { newTab: true },
): Promise<{ ok: boolean; error?: string }> {
    const fresh = agentsStore.getState().cards[card.id] ?? card;
    const sessionId = liveEpisodeSessionId(fresh);

    if (!sessionId) {
        const revived = await reviveAgentCard(fresh, {
            targetTabId: 'tabId' in target ? target.tabId : '__new__',
        });
        if (!revived.ok) {
            return { ok: false, error: revived.error ?? 'Could not bring this agent back' };
        }
        return setAgentBackground(agentsStore.getState().cards[fresh.id] ?? fresh, false);
    }

    const result = await setAgentBackground(fresh, false);

    const panes = usePanesStore.getState();
    if ('tabId' in target && panes.tabs.some((t) => t.id === target.tabId)) {
        panes.addPaneToTab(target.tabId, sessionId);
    } else {
        panes.newTab(sessionId);
    }
    focusSession(sessionId);
    return result;
}

export async function backgroundPaneSession(sessionId: string): Promise<{ ok: boolean; error?: string }> {
    const card = Object.values(agentsStore.getState().cards)
        .find((c) => c.lineage?.some((ep) => ep.sessionId === sessionId));
    if (!card) return { ok: false, error: 'no agent card owns this session' };
    return setAgentBackground(card, true);
}

import * as React from 'react';

import { liveEpisodeSessionId } from '@/agents/agentFormat';
import { projectLabel } from '@/agents/agentSearch';
import { agentsStore, useAllAgents, type AgentCard } from '@/agents/agentsStore';
import { agentRowIdentity, cardNameForSession } from '@/components/fleetAttention';
import { findLeaf, collectLeaves } from '@/panes/paneTree';
import { usePanesStore } from '@/panes/panesStore';
import { storage } from '@/sync/storage';
import { useStableSelector } from '@/sync/useStableSelector';
import { t } from '@/text';
import { useBootMarkOnce } from '@/utils/bootMarks';
import { deriveState, type FleetAgent } from './fleetModel';
import type { StatusState } from '@/orbit/status';

const ACTIVITY_BUCKET_MS = 30_000;

function sameAgent(a: FleetAgent, b: FleetAgent): boolean {
    return a.sessionId === b.sessionId && a.tabId === b.tabId && a.tabLabel === b.tabLabel && a.tabIndex === b.tabIndex && a.leafId === b.leafId && a.name === b.name
        && a.projectPath === b.projectPath && a.machineId === b.machineId && a.machineName === b.machineName
        && a.state === b.state && a.lastActivity === b.lastActivity && a.fromCache === b.fromCache && a.unresolved === b.unresolved;
}

export function useFleetAgents(): FleetAgent[] {
    const agents = useFleetAgentsRaw();
    useBootMarkOnce('fleet:rail-rows-tappable', agents.length > 0);
    const untitled = t('sidebar.untitledAgent');
    useBootMarkOnce('fleet:rail-rows-real-names', agents.some((a) => a.name !== untitled));
    useBootMarkOnce('fleet:rail-rows-live-status', agents.some((a) => !a.fromCache && a.state !== 'off'));
    return agents;
}

function useFleetAgentsRaw(): FleetAgent[] {
    const tabs = usePanesStore((s) => s.tabs);
    const cards = agentsStore((s) => s.cards);
    const known = React.useRef(new Map<string, FleetAgent>());

    return useStableSelector(storage, (store) => {
        void cards;
        const sessions = store.sessions;
        const unread = store.unreadSessionIds;
        const machines = store.machines;
        const summaries = store.sessionSummaries;
        const seen = new Set<string>();
        const out: FleetAgent[] = [];
        for (const [tabIndex, tab] of tabs.entries()) {
            const label = tab.name ?? '';
            for (const leaf of collectLeaves(tab.root)) {
                if ((leaf.kind && leaf.kind !== 'session') || !leaf.sessionId || seen.has(leaf.sessionId)) continue;
                seen.add(leaf.sessionId);
                const session = sessions[leaf.sessionId];
                const cached = session ? undefined : summaries[leaf.sessionId];
                if (cached) {
                    const machine = cached.machineId ? machines[cached.machineId] : undefined;
                    const next: FleetAgent = {
                        sessionId: leaf.sessionId, tabId: tab.id, tabLabel: label, tabIndex, leafId: leaf.id,
                        name: cached.name, projectPath: cached.path, machineId: cached.machineId,
                        machineName: machine?.metadata?.displayName || machine?.metadata?.host || '',
                        state: cached.lastState,
                        lastActivity: Math.floor(cached.activeAt / ACTIVITY_BUCKET_MS) * ACTIVITY_BUCKET_MS,
                        fromCache: true,
                    };
                    const prev = known.current.get(leaf.sessionId);
                    const agent = prev && sameAgent(prev, next) ? prev : next;
                    known.current.set(leaf.sessionId, agent);
                    out.push(agent);
                    continue;
                }
                const meta = session?.metadata;
                const path = meta?.path ?? '';
                const project = path ? projectLabel(path, meta?.homeDir ?? undefined) : '';
                const identity = agentRowIdentity({
                    cardName: cardNameForSession(leaf.sessionId, project),
                    summary: meta?.summary?.text,
                    project,
                });
                const machine = meta?.machineId ? machines[meta.machineId] : undefined;
                const next: FleetAgent = {
                    sessionId: leaf.sessionId,
                    tabId: tab.id,
                    tabLabel: label,
                    tabIndex,
                    leafId: leaf.id,
                    name: identity.name,
                    projectPath: path,
                    machineId: meta?.machineId ?? '',
                    machineName: machine?.metadata?.displayName || machine?.metadata?.host || meta?.host || '',
                    state: deriveState({
                        exists: !!session,
                        blocked: Object.keys(session?.agentState?.requests ?? {}).length > 0,
                        unread: unread.has(leaf.sessionId),
                        active: !!session?.active,
                        thinking: !!session?.thinking,
                    }),
                    lastActivity: Math.floor((session?.updatedAt ?? 0) / ACTIVITY_BUCKET_MS) * ACTIVITY_BUCKET_MS,
                    unresolved: !session,
                };
                const prev = known.current.get(leaf.sessionId);
                const agent = prev && sameAgent(prev, next) ? prev : next;
                known.current.set(leaf.sessionId, agent);
                out.push(agent);
            }
        }
        return out;
    }, (a, b) => a.length === b.length && a.every((x, i) => sameAgent(x, b[i])));
}

export function useFocusedSessionId(): string | null {
    return usePanesStore((s) => {
        const tab = s.tabs.find((t) => t.id === s.activeTabId);
        const leaf = tab && s.focusedLeafId ? findLeaf(tab.root, s.focusedLeafId) : null;
        return leaf && (!leaf.kind || leaf.kind === 'session') ? leaf.sessionId : null;
    });
}

export interface ParkedEntry {
    card: AgentCard;
    sessionId: string | null;
    state: StatusState;
}

export function useParkedAgents(): ParkedEntry[] {
    const cards = useAllAgents();
    const parked = React.useMemo(() => cards
        .filter((c) => c.background && c.state !== 'archived')
        .sort((a, b) => (b.background?.backgroundedAt ?? 0) - (a.background?.backgroundedAt ?? 0)), [cards]);
    return useStableSelector(storage, (store) => {
        const sessions = store.sessions;
        const unread = store.unreadSessionIds;
        return parked.map((card) => {
            const sessionId = liveEpisodeSessionId(card);
            const state: StatusState = sessionId
                ? deriveState({
                    exists: !!sessions[sessionId],
                    blocked: Object.keys(sessions[sessionId]?.agentState?.requests ?? {}).length > 0,
                    unread: unread.has(sessionId),
                    active: !!sessions[sessionId]?.active,
                    thinking: !!sessions[sessionId]?.thinking,
                })
                : 'off';
            return { card, sessionId, state };
        });
    }, (a, b) => a.length === b.length && a.every((e, i) => e.card === b[i].card && e.sessionId === b[i].sessionId && e.state === b[i].state));
}

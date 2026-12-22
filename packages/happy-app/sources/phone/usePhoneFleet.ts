import * as React from 'react';
import { useRouter } from 'expo-router';

import { storage } from '@/sync/storage';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves, isBrowserLeaf, isDocLeaf, type PaneLeaf } from '@/panes/paneTree';
import { paneAttention } from '@/panes/commands';
import { projectLabel } from '@/agents/agentSearch';
import { agentsStore, useAllAgents, type AgentCard } from '@/agents/agentsStore';
import { agentRowIdentity, cardDisplayName } from '@/components/fleetAttention';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';
import { sync } from '@/sync/sync';
import { t } from '@/text';
import { useBootMarkOnce } from '@/utils/bootMarks';
import { summaryRowFacts } from '@/sync/sessionSummaries';
import { byRecency, holdOrder, toRow, type FleetRow, type FleetRowInput } from './fleetList';

function cardsBySession(cards: Record<string, AgentCard>): Map<string, AgentCard> {
    const out = new Map<string, AgentCard>();
    for (const card of Object.values(cards)) {
        for (const ep of card.lineage ?? []) out.set(ep.sessionId, card);
    }
    return out;
}

export function usePhoneFleet(): { rows: FleetRow[]; hidden: FleetRow[]; cardBySession: Map<string, AgentCard> } {
    const tabs = usePanesStore((s) => s.tabs);
    const sessions = storage((s) => s.sessions);
    const unread = storage((s) => s.unreadSessionIds);
    const cards = agentsStore((s) => s.cards);
    const summaries = storage((s) => s.sessionSummaries);
    const cardBySession = React.useMemo(() => cardsBySession(cards), [cards]);

    const result = React.useMemo(() => {
        const toInput = (tabId: string, leaf: PaneLeaf): FleetRowInput | null => {
            if (isBrowserLeaf(leaf) || isDocLeaf(leaf) || !leaf.sessionId) return null;
            const session = sessions[leaf.sessionId];
            const cached = session ? undefined : summaries[leaf.sessionId];
            if (cached) {
                const label = cached.path ? projectLabel(cached.path, cached.homeDir ?? undefined) : '';
                return {
                    sessionId: leaf.sessionId,
                    tabId,
                    leafId: leaf.id,
                    name: cached.name,
                    project: label === cached.name ? '' : label,
                    ...summaryRowFacts(cached),
                    updatedAt: cached.activeAt,
                    fromCache: true,
                };
            }
            const meta = session?.metadata;
            const path = meta?.path ?? '';
            const label = path ? projectLabel(path, meta?.homeDir ?? undefined) : '';
            const identity = agentRowIdentity({
                cardName: cardDisplayName(cardBySession.get(leaf.sessionId), label),
                summary: meta?.summary?.text,
                project: label,
            });
            return {
                sessionId: leaf.sessionId,
                tabId,
                leafId: leaf.id,
                name: identity.name,
                project: identity.project,
                attention: paneAttention(leaf.sessionId),
                active: !!session?.active,
                thinking: !!session?.thinking,
                updatedAt: session?.updatedAt ?? 0,
                unresolved: !session,
            };
        };
        const rows = new Map<string, FleetRow>();
        const hidden = new Map<string, FleetRow>();
        for (const tab of tabs) {
            for (const leaf of collectLeaves(tab.root)) {
                const input = rows.has(leaf.sessionId) ? null : toInput(tab.id, leaf);
                if (input) rows.set(input.sessionId, toRow(input));
            }
        }
        for (const tab of tabs) {
            for (const h of tab.hiddenLeaves ?? []) {
                const seen = rows.has(h.leaf.sessionId) || hidden.has(h.leaf.sessionId);
                const input = seen ? null : toInput(tab.id, h.leaf);
                if (input) hidden.set(input.sessionId, toRow(input));
            }
        }
        return { rows: byRecency([...rows.values()]), hidden: byRecency([...hidden.values()]), cardBySession };
    }, [tabs, sessions, unread, cardBySession, summaries]);
    useBootMarkOnce('fleet:phone-rows-tappable', result.rows.length > 0);
    const untitled = t('sidebar.untitledAgent');
    useBootMarkOnce('fleet:phone-rows-real-names', result.rows.some((r) => r.name !== untitled));
    useBootMarkOnce('fleet:phone-rows-live-status', result.rows.some((r) => !r.fromCache));
    return result;
}

export function useHeldRows(rows: FleetRow[], epoch: number): FleetRow[] {
    const held = React.useRef<{ epoch: number; order: string[] }>({ epoch: -1, order: [] });
    return React.useMemo(() => {
        const next = held.current.epoch === epoch ? holdOrder(held.current.order, rows) : rows;
        held.current = { epoch, order: next.map((r) => r.sessionId) };
        return next;
    }, [rows, epoch]);
}

export function useParkedAgents(): AgentCard[] {
    const cards = useAllAgents();
    return React.useMemo(
        () => cards
            .filter((c) => c.background && c.state !== 'archived')
            .sort((a, b) => (b.background?.backgroundedAt ?? 0) - (a.background?.backgroundedAt ?? 0)),
        [cards],
    );
}

const OPEN_GUARD_MS = 800;
let openGuardUntil = 0;
function claimOpen(): boolean {
    const now = Date.now();
    if (now < openGuardUntil) return false;
    openGuardUntil = now + OPEN_GUARD_MS;
    return true;
}

export function useOpenAgent() {
    const router = useRouter();
    const switchTab = usePanesStore((s) => s.switchTab);
    const focusLeaf = usePanesStore((s) => s.focusLeaf);
    return React.useCallback((tabId: string, leafId: string, sessionId: string) => {
        if (!claimOpen()) return;
        sync.prioritizeSession(sessionId);
        switchTab(tabId);
        focusLeaf(leafId);
        navigateToWorkspaceSession(router, sessionId, undefined, { nativeMode: 'navigate' });
    }, [switchTab, focusLeaf, router]);
}

export function useOpenHiddenAgent() {
    const router = useRouter();
    const switchTab = usePanesStore((s) => s.switchTab);
    return React.useCallback((tabId: string, sessionId: string) => {
        if (!claimOpen()) return;
        sync.prioritizeSession(sessionId);
        switchTab(tabId);
        navigateToWorkspaceSession(router, sessionId, undefined, { nativeMode: 'navigate' });
    }, [switchTab, router]);
}

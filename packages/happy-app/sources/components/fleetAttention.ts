import * as React from 'react';

import { storage } from '@/sync/storage';
import { useStableSelector } from '@/sync/useStableSelector';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves, type PaneLeaf } from '@/panes/paneTree';
import { paneAttention, type Attention } from '@/panes/commands';
import { projectLabel } from '@/agents/agentSearch';
import { agentsStore, type AgentCard } from '@/agents/agentsStore';
import { cardForSession, charterForCard } from '@/agents/sessionCard';
import { t } from '@/text';
import type { Message } from '@/sync/typesMessage';

export function agentRowIdentity(input: {
    summary?: string | null;
    project?: string | null;
    cardName?: string | null;
}): {
    name: string;
    project: string;
} {
    const cardName = input.cardName?.trim() ?? '';
    const summary = input.summary?.trim() ?? '';
    const project = input.project?.trim() ?? '';
    const name = cardName || summary || project || t('sidebar.untitledAgent');
    return { name, project: name === project ? '' : project };
}

export function cardNameForSession(sessionId: string, projectBasename?: string): string {
    return cardDisplayName(cardForSession(sessionId), projectBasename);
}

export function cardDisplayName(card: AgentCard | null | undefined, projectBasename?: string): string {
    if (!card) return '';
    const name = card.name?.trim() ?? '';
    const selfChosen = name && name !== (projectBasename ?? '') ? name : '';
    return selfChosen || charterForCard(card) || '';
}

export const OUTCOME_MAX = 120;

function stripMarkdown(line: string): string {
    return line
        .replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|>\s*|\d+[.)]\s+)/, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[`*_~]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function clampOutcome(text: string): string {
    return text.length <= OUTCOME_MAX ? text : text.slice(0, OUTCOME_MAX - 1).trimEnd() + '\u2026';
}

export function firstSentence(text: string): string {
    const withoutFences = text.replace(/```[\s\S]*?(```|$)/g, '\n');
    for (const raw of withoutFences.split('\n')) {
        const line = stripMarkdown(raw);
        if (!line) continue;
        const m = line.match(/^.*?[.!?](?=\s|$)/);
        return clampOutcome(m ? m[0] : line);
    }
    return '';
}

const SCOPE_OPENER = /^(own|owns|owner|charter|scope)\b\s*:/i;
const OUTCOME_CLAUSE = /\b(did|done|shipped|outcome|result|delivered)\s*:\s*(.+)$/i;

export function digestOutcome(digest: string): string {
    const lines = digest.split('\n').map(stripMarkdown).filter(Boolean);
    for (const line of lines) {
        const m = line.match(OUTCOME_CLAUSE);
        if (m) return clampOutcome(m[2].trim());
    }
    const first = lines[0] ?? '';
    return first && !SCOPE_OPENER.test(first) ? clampOutcome(first) : '';
}

function firstLine(text: string): string {
    for (const raw of text.split('\n')) {
        const line = stripMarkdown(raw);
        if (line) return clampOutcome(line);
    }
    return '';
}

export function outcomeLine(
    card: { digest?: string | null } | null | undefined,
    messages: readonly Message[] | null | undefined,
    summary: string | null | undefined,
): string {
    const digest = card?.digest ? digestOutcome(card.digest) : '';
    if (digest) return digest;
    if (messages) {
        let newest: { createdAt: number; text: string } | null = null;
        for (const m of messages) {
            if (m.kind !== 'agent-text' || m.isThinking || !m.text.trim()) continue;
            if (!newest || m.createdAt > newest.createdAt) newest = { createdAt: m.createdAt, text: m.text };
        }
        const sentence = newest ? firstSentence(newest.text) : '';
        if (sentence) return sentence;
    }
    return summary ? firstLine(summary) : '';
}

export function withoutSnoozed<E extends { attention: Attention; pendingRequest: { requestId: string } | null }>(
    entries: E[],
    snoozed: readonly string[],
): E[] {
    if (snoozed.length === 0) return entries;
    const hidden = new Set(snoozed);
    return entries.filter((e) => !(e.attention === 'blocked' && e.pendingRequest && hidden.has(e.pendingRequest.requestId)));
}

export function pruneSnoozed(snoozed: readonly string[], pending: ReadonlySet<string>): string[] {
    return snoozed.filter((id) => pending.has(id));
}

export interface FleetEntry {
    tabId: string;
    leaf: PaneLeaf;
    sessionId: string;
    attention: Attention;
    name: string;
    project: string;
    updatedAt: number;
    outcome?: string;
    pendingRequest: { requestId: string; tool: string; toolInput?: unknown } | null;
}

function entryFor(tabId: string, leaf: PaneLeaf, attention: Attention): FleetEntry {
    const session = storage.getState().sessions[leaf.sessionId];
    const meta = session?.metadata;
    const requests = Object.entries(session?.agentState?.requests ?? {});
    const first = requests[0];
    const project = meta?.path ? projectLabel(meta.path, meta.homeDir ?? undefined) : '';
    const identity = agentRowIdentity({
        cardName: cardNameForSession(leaf.sessionId, project),
        summary: meta?.summary?.text,
        project,
    });
    const rawOutcome = attention === 'unread'
        ? outcomeLine(cardForSession(leaf.sessionId), storage.getState().sessionMessages[leaf.sessionId]?.messages, meta?.summary?.text)
        : '';
    const outcome = rawOutcome && rawOutcome !== identity.name ? rawOutcome : undefined;
    return {
        tabId,
        leaf,
        sessionId: leaf.sessionId,
        attention,
        name: identity.name,
        project: identity.project,
        updatedAt: session?.updatedAt ?? 0,
        outcome,
        pendingRequest: first
            ? { requestId: first[0], tool: first[1].tool, toolInput: first[1].arguments }
            : null,
    };
}

export interface FleetAttention {
    needsYou: FleetEntry[];
    working: FleetEntry[];
}

function sameEntry(a: FleetEntry, b: FleetEntry): boolean {
    return a.sessionId === b.sessionId && a.tabId === b.tabId && a.leaf === b.leaf && a.attention === b.attention
        && a.name === b.name && a.project === b.project && a.outcome === b.outcome
        && a.pendingRequest?.requestId === b.pendingRequest?.requestId
        && a.pendingRequest?.tool === b.pendingRequest?.tool
        && a.pendingRequest?.toolInput === b.pendingRequest?.toolInput;
}
const sameEntries = (a: FleetEntry[], b: FleetEntry[]) => a.length === b.length && a.every((e, i) => sameEntry(e, b[i]));
const sameAttention = (a: FleetAttention, b: FleetAttention) => sameEntries(a.needsYou, b.needsYou) && sameEntries(a.working, b.working);

export function useFleetAttention(): FleetAttention {
    const tabs = usePanesStore((s) => s.tabs);
    const cards = agentsStore((s) => s.cards);

    return useStableSelector(storage, (state) => {
        void cards;
        const sessions = state.sessions;
        const blocked: FleetEntry[] = [];
        const unread: FleetEntry[] = [];
        const working: FleetEntry[] = [];
        for (const tab of tabs) {
            for (const leaf of collectLeaves(tab.root)) {
                const attention = paneAttention(leaf.sessionId);
                const session = sessions[leaf.sessionId];
                if (attention === 'none' && !(session?.active && session.thinking)) continue;
                const entry = entryFor(tab.id, leaf, attention);
                if (attention === 'blocked') blocked.push(entry);
                else if (attention === 'unread') unread.push(entry);
                else working.push(entry);
            }
        }
        const newestFirst = (a: FleetEntry, b: FleetEntry) => b.updatedAt - a.updatedAt;
        blocked.sort(newestFirst);
        unread.sort(newestFirst);
        working.sort(newestFirst);
        return { needsYou: [...blocked, ...unread], working };
    }, sameAttention);
}

export function useInboxAttention(): FleetAttention {
    const fleet = useFleetAttention();
    const snoozed = storage((s) => s.localSettings.inboxSnoozedRequestIds);
    React.useEffect(() => {
        if (!snoozed?.length) return;
        const sessions = storage.getState().sessions;
        if (Object.keys(sessions).length === 0) return;
        const pending = new Set<string>();
        for (const session of Object.values(sessions)) {
            for (const id of Object.keys(session.agentState?.requests ?? {})) pending.add(id);
        }
        const next = pruneSnoozed(snoozed, pending);
        if (next.length !== snoozed.length) storage.getState().applyLocalSettings({ inboxSnoozedRequestIds: next });
    }, [snoozed, fleet]);
    return React.useMemo(
        () => ({ ...fleet, needsYou: withoutSnoozed(fleet.needsYou, snoozed ?? []) }),
        [fleet, snoozed],
    );
}

export function useNeedsYouCount(): number {
    return useInboxAttention().needsYou.length;
}

export function sessionStatusLine(sessionId: string): string {
    const session = storage.getState().sessions[sessionId];
    if (!session) return t('sidebar.statusOffline');
    const requests = Object.entries(session.agentState?.requests ?? {});
    if (requests.length > 0) return t('sidebar.statusBlocked');
    if (storage.getState().unreadSessionIds.has(sessionId)) return t('sidebar.statusUnread');
    if (!session.active) return t('sidebar.statusOffline');
    if (session.thinking) return t('sidebar.statusWorking');
    return t('sidebar.statusIdle');
}

import { agentsStore } from '@/agents/agentsStore';
import { projectLabel } from '@/agents/agentSearch';
import { agentRowIdentity, cardNameForSession } from '@/components/fleetAttention';
import { saveSessionSummariesRaw } from '@/sync/persistence';
import { storage } from '@/sync/storage';
import { sameSummaries, serializeSessionSummaries, type SessionSummary } from '@/sync/sessionSummaries';
import { deriveState } from './fleetModel';

const WRITE_INTERVAL_MS = 2000;

let started = false;

export function buildSummaries(): SessionSummary[] {
    const state = storage.getState();
    const out = new Map<string, SessionSummary>();
    if (!state.isDataReady) {
        for (const s of Object.values(state.sessionSummaries)) out.set(s.id, s);
    }
    for (const session of Object.values(state.sessions)) {
        const meta = session.metadata;
        if (meta?.isSideChat) continue;
        const path = meta?.path ?? '';
        const project = path ? projectLabel(path, meta?.homeDir ?? undefined) : '';
        const identity = agentRowIdentity({
            cardName: cardNameForSession(session.id, project),
            summary: meta?.summary?.text,
            project,
        });
        out.set(session.id, {
            id: session.id,
            name: identity.name,
            path,
            homeDir: meta?.homeDir ?? null,
            machineId: meta?.machineId ?? '',
            lastState: deriveState({
                exists: true,
                blocked: Object.keys(session.agentState?.requests ?? {}).length > 0,
                unread: state.unreadSessionIds.has(session.id),
                active: !!session.active,
                thinking: !!session.thinking,
            }),
            activeAt: session.updatedAt,
        });
    }
    return [...out.values()];
}

export function startSessionSummaryPersistence(): void {
    if (started) return;
    started = true;
    let written = Object.values(storage.getState().sessionSummaries);
    let timer: ReturnType<typeof setTimeout> | null = null;

    const flush = () => {
        timer = null;
        try {
            const next = buildSummaries();
            if (next.length === 0 || sameSummaries(written, next)) return;
            saveSessionSummariesRaw(serializeSessionSummaries(next));
            written = next;
        } catch (e) {
            console.warn('[fleet] session summary persist failed', e);
        }
    };
    const schedule = () => { if (!timer) timer = setTimeout(flush, WRITE_INTERVAL_MS); };

    storage.subscribe((s, prev) => {
        if (s.sessions !== prev.sessions || s.unreadSessionIds !== prev.unreadSessionIds || s.isDataReady !== prev.isDataReady) schedule();
    });
    agentsStore.subscribe(schedule);
    schedule();
}

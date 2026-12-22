import * as React from 'react';
import { create } from 'zustand';

import { agentsStore } from '@/agents/agentsStore';
import { loadRepoWorkspacesRaw, saveRepoWorkspacesRaw } from '@/sync/persistence';
import { storage } from '@/sync/storage';
import { isMachineOnline } from '@/utils/machineUtils';
import { candidateRepos, type Membership, type RepoWorkspace } from './model';
import { listWorkspaces } from './ops';

function loadCached(): RepoWorkspace[] {
    try {
        const parsed = JSON.parse(loadRepoWorkspacesRaw() ?? '[]');
        return Array.isArray(parsed) ? parsed.filter((w) => w && typeof w.path === 'string' && typeof w.machineId === 'string') : [];
    } catch {
        return [];
    }
}

export const useRepoWorkspaces = create<{ workspaces: RepoWorkspace[] }>(() => ({ workspaces: loadCached() }));

export function knownRepos(machineId: string): string[] {
    const paths: string[] = [];
    for (const session of Object.values(storage.getState().sessions)) {
        if (session.metadata?.machineId === machineId && session.metadata.path) paths.push(session.metadata.path);
    }
    for (const card of Object.values(agentsStore.getState().cards)) {
        if (card.machineId !== machineId) continue;
        if (card.projectPath) paths.push(card.projectPath);
        if (card.workspace) paths.push(card.workspace.path);
    }
    for (const ws of useRepoWorkspaces.getState().workspaces) {
        if (ws.machineId === machineId) paths.push(ws.repoPath);
    }
    return candidateRepos(paths);
}

export function membershipOf(cards: ReturnType<typeof agentsStore.getState>['cards']): Membership {
    const members = new Map<string, string>();
    for (const card of Object.values(cards)) {
        if (!card.workspace) continue;
        for (const episode of card.lineage) members.set(episode.sessionId, card.workspace.path);
    }
    return members;
}

export function useMembership(): Membership {
    const cards = agentsStore((s) => s.cards);
    return React.useMemo(() => membershipOf(cards), [cards]);
}

let refreshing: Promise<void> | null = null;

export function refreshRepoWorkspaces(): Promise<void> {
    refreshing ??= (async () => {
        const machines = Object.values(storage.getState().machines).filter((m) => m && isMachineOnline(m));
        let next = useRepoWorkspaces.getState().workspaces;
        for (const machine of machines) {
            const listed = await listWorkspaces(machine.id, knownRepos(machine.id));
            if (listed.ok) next = [...next.filter((w) => w.machineId !== machine.id), ...listed.workspaces];
        }
        const current = useRepoWorkspaces.getState().workspaces;
        if (JSON.stringify(next) !== JSON.stringify(current)) {
            useRepoWorkspaces.setState({ workspaces: next });
            saveRepoWorkspacesRaw(JSON.stringify(next));
        }
    })().finally(() => { refreshing = null; });
    return refreshing;
}

const REFRESH_MS = 60_000;

export function useWorkspacesFresh(ready: boolean): void {
    const cards = agentsStore((s) => s.cards);
    const repos = React.useMemo(
        () => candidateRepos(Object.values(cards).flatMap((c) => [c.projectPath, c.workspace?.path ?? ''])).join('|'),
        [cards],
    );
    React.useEffect(() => {
        if (!ready) return;
        void refreshRepoWorkspaces();
        const timer = setInterval(() => { void refreshRepoWorkspaces(); }, REFRESH_MS);
        return () => clearInterval(timer);
    }, [ready, repos]);
}

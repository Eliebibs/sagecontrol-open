import { agentsStore } from '@/agents/agentsStore';
import { collectLeaves } from '@/panes/paneTree';
import { usePanesStore } from '@/panes/panesStore';
import { agentSetWorkspaceRPC, machineSpawnNewSession } from '@/sync/ops';
import { sync } from '@/sync/sync';
import type { RepoWorkspace } from './model';
import type { Outcome } from './ops';
import { membershipOf } from './store';

export function workspaceTabId(workspace: RepoWorkspace): string | null {
    const members = membershipOf(agentsStore.getState().cards);
    let best: { id: string; count: number } | null = null;
    for (const tab of usePanesStore.getState().tabs) {
        const count = collectLeaves(tab.root).filter((leaf) => !!leaf.sessionId && members.get(leaf.sessionId) === workspace.path).length;
        if (count > 0 && (!best || count > best.count)) best = { id: tab.id, count };
    }
    return best?.id ?? null;
}

export async function setAgentWorkspace(machineId: string, sessionId: string, workspace: RepoWorkspace | null): Promise<Outcome> {
    const result = await agentSetWorkspaceRPC(machineId, sessionId, workspace ? { path: workspace.path, name: workspace.name } : null);
    return result.ok ? { ok: true } : { ok: false, error: result.error ?? 'The machine refused' };
}

export async function startAgentInWorkspace(workspace: RepoWorkspace): Promise<Outcome<{ sessionId: string }>> {
    const spawned = await machineSpawnNewSession({ machineId: workspace.machineId, directory: workspace.repoPath, approvedNewDirectoryCreation: false });
    if (spawned.type !== 'success') {
        return { ok: false, error: spawned.type === 'error' ? spawned.errorMessage : 'Could not start an agent in this repo' };
    }
    const tabId = workspaceTabId(workspace);
    const joined = await setAgentWorkspace(workspace.machineId, spawned.sessionId, workspace);

    usePanesStore.getState().claimSession(spawned.sessionId);
    await sync.refreshSessions();
    if (tabId) {
        usePanesStore.getState().addPaneToTab(tabId, spawned.sessionId);
    } else {
        usePanesStore.getState().renameTab(usePanesStore.getState().newTab(spawned.sessionId), workspace.name);
    }
    return joined.ok ? { ok: true, sessionId: spawned.sessionId } : joined;
}

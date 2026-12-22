import { groupFleet, pathBasename, type FleetAgent, type FleetGroup } from '@/fleet/fleetModel';
import type { StatusState } from '@/orbit/status';

export const WORKSPACES_DIR = 'workspaces';
export const CHARTER_FILE = 'CHARTER.md';
export const BOARD_FILE = 'BOARD.md';
export const WORKSPACE_MARKER = '<!-- sagecontrol-workspace -->';
const TITLE = '# Workspace: ';

export interface RepoWorkspace {
    machineId: string;
    repoPath: string;
    path: string;
    name: string;
}

export function slugify(name: string): string {
    return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}

export function workspacePath(repoPath: string, name: string): string {
    return `${repoPath.replace(/\/+$/, '')}/${WORKSPACES_DIR}/${slugify(name)}`;
}

export function renderCharterFile(name: string, charter: string): string {
    return `${WORKSPACE_MARKER}\n${TITLE}${name}\n\n${charter.trim()}\n`;
}

export function charterOf(file: string): string {
    if (!file.startsWith(WORKSPACE_MARKER)) return '';
    const lines = file.split('\n');
    const title = lines.findIndex((l) => l.startsWith(TITLE));
    return title === -1 ? '' : lines.slice(title + 1).join('\n').trim();
}

export type Membership = ReadonlyMap<string, string>;

export function candidateRepos(paths: readonly string[]): string[] {
    const out = new Set<string>();
    for (const path of paths) {
        if (!path.startsWith('/')) continue;
        const at = path.lastIndexOf(`/${WORKSPACES_DIR}/`);
        out.add(at > 0 ? path.slice(0, at) : path.replace(/\/+$/, ''));
    }
    return [...out].filter(Boolean).sort();
}

export interface FleetWorkspace {
    workspace: RepoWorkspace;
    agents: FleetAgent[];
    needsYouCount: number;
    topState: StatusState;
}

export interface FleetRepo extends FleetGroup {
    machineId: string;
    repoPath: string;
    workspaces: FleetWorkspace[];
}

const RANK: Record<StatusState, number> = { needsYou: 0, working: 1, readyUnread: 2, ready: 3, off: 4 };

export function groupFleetByRepo(agents: readonly FleetAgent[], workspaces: readonly RepoWorkspace[], members: Membership, unknownLabel = 'Other'): FleetRepo[] {
    const byPath = new Map(workspaces.map((ws) => [`${ws.machineId}|${ws.path}`, ws]));
    const home = new Map<string, RepoWorkspace>();
    const original = new Map<string, FleetAgent>();
    const placed = agents.map((agent) => {
        original.set(agent.sessionId, agent);
        const ws = byPath.get(`${agent.machineId}|${members.get(agent.sessionId) ?? ''}`);
        if (!ws) return agent;
        home.set(agent.sessionId, ws);
        return { ...agent, projectPath: ws.repoPath };
    });

    const repos = groupFleet(placed, unknownLabel).map((group): FleetRepo => ({
        ...group,
        machineId: group.agents[0].machineId,
        repoPath: group.agents[0].projectPath,
        agents: group.agents.filter((a) => !home.has(a.sessionId)).map((a) => original.get(a.sessionId)!),
        workspaces: [],
    }));

    const byKey = new Map(repos.map((r) => [r.key, r]));
    for (const ws of [...workspaces].sort((a, b) => a.name.localeCompare(b.name))) {
        const key = `${ws.machineId}|${ws.repoPath}`;
        let repo = byKey.get(key);
        if (!repo) {
            repo = { key, label: pathBasename(ws.repoPath) || unknownLabel, agents: [], needsYouCount: 0, topState: 'off', machineId: ws.machineId, repoPath: ws.repoPath, workspaces: [] };
            byKey.set(key, repo);
            repos.push(repo);
        }
        const mine = agents.filter((a) => home.get(a.sessionId) === ws)
            .sort((a, b) => RANK[a.state] - RANK[b.state] || b.lastActivity - a.lastActivity || a.name.localeCompare(b.name));
        repo.workspaces.push({
            workspace: ws,
            agents: mine,
            needsYouCount: mine.filter((a) => a.state === 'needsYou').length,
            topState: mine.reduce<StatusState>((best, a) => (RANK[a.state] < RANK[best] ? a.state : best), 'off'),
        });
    }
    return repos;
}

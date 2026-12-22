import { describe, expect, it } from 'vitest';
import type { FleetAgent } from '@/fleet/fleetModel';
import { candidateRepos, charterOf, groupFleetByRepo, renderCharterFile, slugify, workspacePath, type RepoWorkspace } from './model';

const agent = (sessionId: string, projectPath: string, over: Partial<FleetAgent> = {}): FleetAgent => ({
    sessionId, tabId: 't1', leafId: `l-${sessionId}`, name: sessionId, projectPath,
    machineId: 'mac', machineName: 'Mac', state: 'ready', lastActivity: 0, ...over,
});
const ws = (repoPath: string, name: string, machineId = 'mac'): RepoWorkspace => ({ machineId, repoPath, path: workspacePath(repoPath, name), name });

describe('workspace folders', () => {
    it('names the folder from the workspace name', () => {
        expect(slugify('Northwind & Co — Intake!')).toBe('northwind-co-intake');
        expect(workspacePath('/repo/acme/', 'Fabrikam Labs')).toBe('/repo/acme/workspaces/fabrikam-labs');
        expect(slugify('***')).toBe('');
    });

    it('writes a charter file that reads back to exactly what was written', () => {
        const charter = 'Own the build pipeline for Northwind.\n\n# A heading of his own\n- Never push to main directly.';
        const file = renderCharterFile('Northwind', charter);
        expect(file.startsWith('<!-- sagecontrol-workspace -->\n# Workspace: Northwind\n')).toBe(true);
        expect(charterOf(file)).toBe(charter);
    });

    it('reads no charter out of a file that is not a workspace', () => {
        expect(charterOf('# Workspace: lookalike\n\nnot ours')).toBe('');
    });

    it('asks about each repo once, including the repo above a workspace folder', () => {
        expect(candidateRepos(['/repo/acme', '/repo/acme/workspaces/northwind', '/repo/sage/', '', 'relative']))
            .toEqual(['/repo/acme', '/repo/sage']);
    });
});

describe('groupFleetByRepo', () => {
    const northwind = ws('/repo/acme', 'Northwind');
    const fabrikam = ws('/repo/acme', 'Fabrikam');
    const solo = ws('/repo/empty', 'Solo');
    const a1 = agent('a1', '/repo/acme');
    const a2 = agent('a2', '/repo/acme', { state: 'needsYou' });
    const a3 = agent('a3', '/repo/acme', { state: 'working' });
    const a4 = agent('a4', '/repo/sage');
    const members = new Map([['a2', northwind.path], ['a3', northwind.path]]);
    const repos = groupFleetByRepo([a1, a2, a3, a4], [northwind, fabrikam, solo], members);
    const acme = repos.find((r) => r.repoPath === '/repo/acme')!;

    it('puts a workspace and its agents under the repo it lives in', () => {
        expect(acme.label).toBe('acme');
        expect(acme.workspaces.map((w) => w.workspace.name)).toEqual(['Fabrikam', 'Northwind']);
        expect(acme.workspaces[1].agents).toEqual([a2, a3]);
        expect(acme.workspaces[1].needsYouCount).toBe(1);
        expect(acme.workspaces[1].topState).toBe('needsYou');
    });
    it('keeps agents that are on their own directly under the repo, as the same objects', () => {
        expect(acme.agents).toEqual([a1]);
        expect(acme.agents[0]).toBe(a1);
        expect(acme.workspaces[1].agents[0]).toBe(a2);
    });
    it('lists a workspace with no agent open, and a repo that holds only workspaces', () => {
        expect(acme.workspaces[0].agents).toEqual([]);
        const empty = repos.find((r) => r.repoPath === '/repo/empty')!;
        expect(empty.agents).toEqual([]);
        expect(empty.workspaces.map((w) => w.workspace.name)).toEqual(['Solo']);
    });
    it('shows a member of another repo\'s workspace under that workspace, not under its own repo', () => {
        const guest = groupFleetByRepo([a4], [northwind], new Map([['a4', northwind.path]]));
        expect(guest.map((r) => [r.label, r.agents.length, r.workspaces[0]?.agents.length])).toEqual([['acme', 0, 1]]);
    });
    it('ignores membership of a workspace this device has not listed, or on another machine', () => {
        const stale = groupFleetByRepo([a1], [ws('/repo/acme', 'Northwind', 'other-mac')], new Map([['a1', northwind.path]]));
        expect(stale.find((r) => r.machineId === 'mac')!.agents).toEqual([a1]);
    });
    it('changes nothing for a fleet with no workspaces', () => {
        const plain = groupFleetByRepo([a1, a4], [], new Map());
        expect(plain.map((r) => [r.label, r.agents.length, r.workspaces.length])).toEqual([['acme', 1, 0], ['sage', 1, 0]]);
    });
});

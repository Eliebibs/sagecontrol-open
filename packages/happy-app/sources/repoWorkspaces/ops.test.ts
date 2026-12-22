import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('@/sync/ops', () => ({
    machineBash: (_machineId: string, command: string, cwd: string) => new Promise((resolve) => {
        execFile('/bin/sh', ['-c', command], { cwd }, (error, stdout, stderr) => resolve({ success: !error, stdout, stderr, exitCode: error ? 1 : 0 }));
    }),
}));

import { createWorkspace, listWorkspaces, readBoard, readCharter, saveBoard, saveCharter } from './ops';

const repo = mkdtempSync(join(tmpdir(), "repo with 'quotes' & spaces-"));
afterAll(() => rmSync(repo, { recursive: true, force: true }));

const charter = `Own the build pipeline for Northwind.\nNever say "$HOME" or \`rm -rf\`; it's 100% literal — ünïcode too.`;

describe('workspaces on disk', () => {
    it('creates the folder with its shared files, and the charter survives the shell untouched', async () => {
        const made = await createWorkspace('mac', repo, 'Northwind & Co', charter);
        expect(made).toMatchObject({ ok: true, workspace: { name: 'Northwind & Co', path: `${repo}/workspaces/northwind-co` } });
        const dir = `${repo}/workspaces/northwind-co`;
        expect(readFileSync(`${dir}/CHARTER.md`, 'utf8')).toBe(`<!-- sagecontrol-workspace -->\n# Workspace: Northwind & Co\n\n${charter}\n`);
        expect(readFileSync(`${dir}/BOARD.md`, 'utf8')).toContain('context board');
        expect(readFileSync(`${dir}/wiki/README.md`, 'utf8')).toContain('wiki');
    });

    it('refuses to overwrite an existing workspace, a missing repo, or an empty name', async () => {
        expect(await createWorkspace('mac', repo, 'northwind co', 'x')).toEqual({ ok: false, error: 'A workspace with that name already exists in this repo' });
        expect(await createWorkspace('mac', `${repo}/nope`, 'A', 'x')).toEqual({ ok: false, error: 'That repo folder does not exist' });
        expect((await createWorkspace('mac', repo, '!!!', 'x')).ok).toBe(false);
    });

    it('lists real workspaces and ignores a folder that merely sits in workspaces/', async () => {
        mkdirSync(`${repo}/workspaces/some-package`, { recursive: true });
        writeFileSync(`${repo}/workspaces/some-package/CHARTER.md`, '# A package in a monorepo\n');
        const listed = await listWorkspaces('mac', [repo, `${repo}/not-a-repo`]);
        expect(listed).toEqual({ ok: true, workspaces: [{ machineId: 'mac', repoPath: repo, path: `${repo}/workspaces/northwind-co`, name: 'Northwind & Co' }] });
    });

    it('reads and rewrites the charter and the board', async () => {
        const [workspace] = (await listWorkspaces('mac', [repo]) as { workspaces: any[] }).workspaces;
        expect(await readCharter(workspace)).toEqual({ ok: true, charter });
        expect((await saveCharter(workspace, 'New charter.')).ok).toBe(true);
        expect(await readCharter(workspace)).toEqual({ ok: true, charter: 'New charter.' });
        expect((await listWorkspaces('mac', [repo]) as { workspaces: any[] }).workspaces[0].name).toBe('Northwind & Co');
        expect((await saveBoard(workspace, '# Board\n- checkout is live\n')).ok).toBe(true);
        expect(await readBoard(workspace)).toEqual({ ok: true, board: '# Board\n- checkout is live\n' });
    });
});

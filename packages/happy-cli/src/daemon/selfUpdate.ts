import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { logger } from '@/ui/logger';

const run = promisify(execFile);

const BUILD_TIMEOUT_MS = 10 * 60_000;
const GIT_TIMEOUT_MS = 60_000;

export type UpdateCheck = {
    ok: boolean;
    behind?: number;
    commits?: string[];
    currentSha?: string;
    remoteSha?: string;
    dirty?: boolean;
    repoPath?: string;
    error?: string;
};

export type UpdateResult = {
    ok: boolean;
    steps?: string[];
    stashRef?: string;
    stashRestored?: boolean;
    restarting?: boolean;
    error?: string;
};

export function repoRoot(): string | null {
    let dir = dirname(new URL(import.meta.url).pathname);
    for (let i = 0; i < 8; i++) {
        if (existsSync(join(dir, '.git')) && existsSync(join(dir, 'packages', 'happy-cli'))) return dir;
        const parent = resolve(dir, '..');
        if (parent === dir) break;
        dir = parent;
    }
    return null;
}

async function git(cwd: string, args: string[], timeout = GIT_TIMEOUT_MS): Promise<string> {
    const env = { ...process.env };
    for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy']) delete env[key];
    const { stdout } = await run('git', args, { cwd, timeout, env, maxBuffer: 8 * 1024 * 1024 });
    return stdout.trim();
}

export async function checkForUpdate(): Promise<UpdateCheck> {
    const root = repoRoot();
    if (!root) return { ok: false, error: 'this daemon is not running from a git checkout' };
    try {
        await git(root, ['fetch', 'origin', 'main', '--quiet']);
        const currentSha = await git(root, ['rev-parse', 'HEAD']);
        const remoteSha = await git(root, ['rev-parse', 'origin/main']);
        const status = await git(root, ['status', '--porcelain']);
        const log = currentSha === remoteSha
            ? ''
            : await git(root, ['log', '--oneline', '--no-decorate', '-12', 'HEAD..origin/main']);
        const commits = log ? log.split('\n').filter(Boolean) : [];
        return {
            ok: true,
            behind: commits.length,
            commits,
            currentSha: currentSha.slice(0, 8),
            remoteSha: remoteSha.slice(0, 8),
            dirty: status.length > 0,
            repoPath: root,
        };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
}

export async function applyUpdate(): Promise<UpdateResult> {
    const root = repoRoot();
    if (!root) return { ok: false, error: 'this daemon is not running from a git checkout' };

    const steps: string[] = [];
    let stashRef: string | undefined;
    let stashRestored: boolean | undefined;

    const env = { ...process.env };
    for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy']) delete env[key];

    try {
        const dirty = (await git(root, ['status', '--porcelain'])).length > 0;
        if (dirty) {
            await git(root, ['stash', 'push', '-u', '-m', 'sagecontrol-update: auto-stash before pull']);
            stashRef = await git(root, ['rev-parse', 'stash@{0}']).catch(() => 'stash@{0}');
            steps.push('stashed local changes');
        }

        await git(root, ['pull', '--ff-only', 'origin', 'main']);
        steps.push('pulled origin/main');

        for (const pkg of ['@slopus/happy-wire', 'happy']) {
            await run('pnpm', ['--filter', pkg, 'build'], { cwd: root, timeout: BUILD_TIMEOUT_MS, env, maxBuffer: 32 * 1024 * 1024 });
            steps.push(`rebuilt ${pkg}`);
        }

        if (stashRef) {
            try {
                await git(root, ['stash', 'pop']);
                stashRestored = true;
                steps.push('restored local changes');
            } catch (error) {
                stashRestored = false;
                return {
                    ok: false,
                    steps,
                    stashRef,
                    stashRestored,
                    error: `Update applied, but your local changes could not be restored automatically. `
                        + `They are safe in ${stashRef} — run \`git stash pop\` in ${root} and resolve the conflict. `
                        + `(${error instanceof Error ? error.message : String(error)})`,
                };
            }
        }

        return { ok: true, steps, stashRef, stashRestored, restarting: true };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.debug(`[SELF UPDATE] failed: ${message}`);
        return {
            ok: false,
            steps,
            stashRef,
            stashRestored,
            error: stashRef
                ? `${message} — your local changes are stashed in ${stashRef}; \`git stash pop\` in ${root} restores them.`
                : message,
        };
    }
}

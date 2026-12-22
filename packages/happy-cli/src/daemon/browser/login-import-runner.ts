import type { ChildProcess } from 'node:child_process';
import { BrowserLoginSummarySchema, type BrowserLoginBrowser, type BrowserLoginSummary } from '@slopus/happy-wire';
import { configuration } from '@/configuration';
import { spawnHappyCLI } from '@/utils/spawnHappyCLI';

const IMPORT_TIMEOUT_MS = 4 * 60_000;
const MAX_OUTPUT_BYTES = 64 * 1024;
const SUMMARY_PREFIX = 'SAGE_BROWSER_IMPORT_SUMMARY=';
const SAFE_ERRORS = new Set([
    'The host did not finish the cookie preview/import. Check the macOS permission prompt, then try again.',
    'macOS did not grant cookie access. Approve the Keychain prompt on the host, then try again.',
    'The selected cookie profile is not readable on the host. Check its permissions and try again.',
    'That browser profile is no longer available. Refresh the profile list.',
    'The selected cookie import could not finish. Check the host browser and try again.',
    'Cookie importer did not return a counts summary. Update the host CLI and try again.',
    'Cookie importer returned an invalid counts summary',
    'Could not start the host cookie importer',
    'Cookie importer exceeded its metadata output limit',
]);
export interface LoginImportSelection { browser: BrowserLoginBrowser; profileId: string; apply: boolean }

export function publicImportError(error: unknown): string {
    const message = error instanceof Error ? error.message : '';
    return SAFE_ERRORS.has(message) ? message : 'The cookie connection could not finish. Check the host and try again.';
}

export function loginImportEnvironment(base: NodeJS.ProcessEnv, happyHomeDir: string): NodeJS.ProcessEnv {
    const environment: NodeJS.ProcessEnv = { ...base, HAPPY_HOME_DIR: happyHomeDir };
    for (const key of Object.keys(environment)) {
        if (/^(?:https?|all|ftp|no)_proxy$/i.test(key) || key === 'DEBUG' || key === 'NODE_DEBUG') delete environment[key];
    }
    return environment;
}

export function safeImportFailure(stderr: string, timedOut: boolean): string {
    if (timedOut) return 'The host did not finish the cookie preview/import. Check the macOS permission prompt, then try again.';
    if (/keychain|safe storage|macOS did not grant/i.test(stderr)) return 'macOS did not grant cookie access. Approve the Keychain prompt on the host, then try again.';
    if (/snapshot|sqlite3|permission|readable|access/i.test(stderr)) return 'The selected cookie profile is not readable on the host. Check its permissions and try again.';
    if (/Profile not found/i.test(stderr)) return 'That browser profile is no longer available. Refresh the profile list.';
    return 'The selected cookie import could not finish. Check the host browser and try again.';
}

export function parseImportSummary(stdout: string): BrowserLoginSummary {
    const marked = stdout.split('\n').find((line) => line.startsWith(SUMMARY_PREFIX));
    if (!marked) throw new Error('Cookie importer did not return a counts summary. Update the host CLI and try again.');
    try { return BrowserLoginSummarySchema.parse(JSON.parse(marked.slice(SUMMARY_PREFIX.length))); }
    catch { throw new Error('Cookie importer returned an invalid counts summary'); }
}

export function runLoginImport(selection: LoginImportSelection): Promise<BrowserLoginSummary> {
    return new Promise((resolve, reject) => {
        let child: ChildProcess;
        try {
            child = spawnHappyCLI([
                'browser', 'import-cookies', '--browser', selection.browser, '--profile', selection.profileId,
                '--happy-home', configuration.happyHomeDir, '--json', ...(selection.apply ? ['--apply'] : []),
            ], { env: loginImportEnvironment(process.env, configuration.happyHomeDir), stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
        } catch { reject(new Error('Could not start the host cookie importer')); return; }
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        let finished = false;
        const terminate = () => {
            try {
                if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
                else child.kill('SIGKILL');
            } catch {  }
        };
        const finish = (error?: Error) => {
            if (finished) return;
            finished = true;
            clearTimeout(timeout);
            if (error) reject(error);
            else {
                try { resolve(parseImportSummary(stdout)); }
                catch (failure) { reject(failure); }
            }
        };
        const timeout = setTimeout(() => {
            timedOut = true;
            terminate();
            finish(new Error(safeImportFailure('', true)));
        }, IMPORT_TIMEOUT_MS);
        timeout.unref?.();
        const collect = (chunk: Buffer, target: 'stdout' | 'stderr') => {
            if (target === 'stdout') stdout += chunk.toString('utf8');
            else stderr += chunk.toString('utf8');
            if (Buffer.byteLength(stdout) + Buffer.byteLength(stderr) > MAX_OUTPUT_BYTES) {
                terminate();
                finish(new Error('Cookie importer exceeded its metadata output limit'));
            }
        };
        child.stdout?.on('data', (chunk: Buffer) => collect(chunk, 'stdout'));
        child.stderr?.on('data', (chunk: Buffer) => collect(chunk, 'stderr'));
        child.once('error', () => finish(new Error('Could not start the host cookie importer')));
        child.once('close', (code) => finish(code === 0 ? undefined : new Error(safeImportFailure(stderr, timedOut))));
    });
}

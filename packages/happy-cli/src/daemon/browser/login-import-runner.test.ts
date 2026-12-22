import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('@/utils/spawnHappyCLI', () => ({ spawnHappyCLI: mocks.spawn }));
import { runLoginImport } from './login-import-runner';

function fakeChild() {
    const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn() });
    mocks.spawn.mockReturnValueOnce(child);
    return child;
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); mocks.spawn.mockReset(); });

it('spawns only an exact selected-profile preview with safe environment and no shell interpolation', async () => {
    vi.stubEnv('HTTPS_PROXY', 'synthetic-launcher-proxy');
    const child = fakeChild();
    const result = runLoginImport({ browser: 'chrome', profileId: 'Profile 1', apply: false });
    const [args, options] = mocks.spawn.mock.calls[0];
    expect(args).toEqual(['browser', 'import-cookies', '--browser', 'chrome', '--profile', 'Profile 1', '--happy-home', expect.any(String), '--json']);
    expect(args).not.toContain('--apply');
    expect(options.env.HTTPS_PROXY).toBeUndefined();
    expect(options.env.HAPPY_HOME_DIR).toBe(args[7]);
    expect(options.stdio).toEqual(['ignore', 'pipe', 'pipe']);
    child.stdout.write('SAGE_BROWSER_IMPORT_SUMMARY={"importable":4,"skipped":2}\n');
    child.emit('close', 0);
    await expect(result).resolves.toEqual({ importable: 4, skipped: 2 });
});

it('adds apply only for an explicitly authorized invocation and keeps stdout counts-only', async () => {
    const child = fakeChild();
    const result = runLoginImport({ browser: 'firefox', profileId: 'selected-profile', apply: true });
    expect(mocks.spawn.mock.calls[0][0].at(-1)).toBe('--apply');
    child.stdout.write('SAGE_BROWSER_IMPORT_SUMMARY={"importable":4,"skipped":2,"total":8,"private":"discard"}\n');
    child.emit('close', 0);
    await expect(result).resolves.toEqual({ importable: 4, skipped: 2, total: 8 });
});

it('never forwards raw failing child stderr', async () => {
    const child = fakeChild();
    const result = runLoginImport({ browser: 'chrome', profileId: 'selected-profile', apply: false });
    child.stderr.write('Keychain command includes synthetic-private-value');
    child.emit('close', 1);
    await expect(result).rejects.toThrow('macOS did not grant cookie access');
});

it('bounds output and terminates the selected worker if it exceeds metadata limits', async () => {
    const child = fakeChild();
    const result = runLoginImport({ browser: 'chrome', profileId: 'selected-profile', apply: false });
    child.stdout.write('x'.repeat(70 * 1024));
    await expect(result).rejects.toThrow('metadata output limit');
    expect(child.kill).toHaveBeenCalledWith('SIGKILL');
});

it('expires an unanswered host prompt without blocking the daemon RPC', async () => {
    vi.useFakeTimers();
    const child = fakeChild();
    const result = runLoginImport({ browser: 'chrome', profileId: 'selected-profile', apply: false });
    const rejected = expect(result).rejects.toThrow('host did not finish');
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    await rejected;
    expect(child.kill).toHaveBeenCalledWith('SIGKILL');
});

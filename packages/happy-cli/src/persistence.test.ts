import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acquireDaemonLock, clearDaemonState, readPersistedSessions, releaseDaemonLock, SandboxConfigSchema } from './persistence';

const mockConfiguration = vi.hoisted(() => ({
    daemonLockFile: '',
    daemonStateFile: '',
    isDaemonProcess: false,
    logsDir: '/tmp',
    sessionsFile: '',
}));

vi.mock('@/configuration', () => ({
    configuration: mockConfiguration,
}));

describe('SandboxConfigSchema', () => {
    it('applies defaults when values are omitted', () => {
        const parsed = SandboxConfigSchema.parse({});

        expect(parsed).toEqual({
            enabled: false,
            sessionIsolation: 'workspace',
            customWritePaths: [],
            denyReadPaths: ['~/.ssh', '~/.aws', '~/.gnupg'],
            extraWritePaths: ['/tmp'],
            denyWritePaths: ['.env'],
            networkMode: 'allowed',
            allowedDomains: [],
            deniedDomains: [],
            allowLocalBinding: true,
        });
    });

    it('accepts a fully custom valid sandbox config', () => {
        const parsed = SandboxConfigSchema.parse({
            enabled: true,
            workspaceRoot: '~/projects',
            sessionIsolation: 'custom',
            customWritePaths: ['~/projects/foo', '/var/tmp'],
            denyReadPaths: ['~/.ssh'],
            extraWritePaths: ['/tmp', '/private/tmp'],
            denyWritePaths: ['.env', '.secrets'],
            networkMode: 'custom',
            allowedDomains: ['api.openai.com', '*.github.com'],
            deniedDomains: ['tracking.example.com'],
            allowLocalBinding: false,
        });

        expect(parsed.enabled).toBe(true);
        expect(parsed.workspaceRoot).toBe('~/projects');
        expect(parsed.sessionIsolation).toBe('custom');
        expect(parsed.networkMode).toBe('custom');
        expect(parsed.allowedDomains).toEqual(['api.openai.com', '*.github.com']);
        expect(parsed.allowLocalBinding).toBe(false);
    });

    it('rejects invalid enum values', () => {
        expect(() =>
            SandboxConfigSchema.parse({
                sessionIsolation: 'invalid',
            }),
        ).toThrow();

        expect(() =>
            SandboxConfigSchema.parse({
                networkMode: 'invalid',
            }),
        ).toThrow();
    });

    it('rejects invalid field types', () => {
        expect(() =>
            SandboxConfigSchema.parse({
                allowLocalBinding: 'yes',
            }),
        ).toThrow();

        expect(() =>
            SandboxConfigSchema.parse({
                denyReadPaths: [123],
            }),
        ).toThrow();
    });
});

describe('acquireDaemonLock', () => {
    let testDir: string;

    beforeEach(() => {
        testDir = mkdtempSync(join(tmpdir(), 'happy-daemon-lock-'));
        mockConfiguration.daemonLockFile = join(testDir, 'daemon.state.json.lock');
    });

    afterEach(() => {
        rmSync(testDir, { recursive: true, force: true });
    });

    it.each([
        ['empty', ''],
        ['non-numeric', 'not-a-pid'],
        ['zero-pid', '0'],
    ])('treats a %s lock file as stale and acquires a fresh lock', async (_label, lockContent) => {
        writeFileSync(mockConfiguration.daemonLockFile, lockContent, 'utf-8');

        // Lock creation is atomic including the PID payload (temp file +
        // hard link), so a payload-less lock can never belong to a live
        // acquirer and is reclaimed on first sight.
        const lockHandle = await acquireDaemonLock(2, 0);

        expect(lockHandle).not.toBeNull();
        expect(readFileSync(mockConfiguration.daemonLockFile, 'utf-8')).toBe(String(process.pid));
        await releaseDaemonLock(lockHandle!);
        expect(existsSync(mockConfiguration.daemonLockFile)).toBe(false);
    });

    it('creates the lock with its PID payload atomically (no temp file left behind)', async () => {
        const lockHandle = await acquireDaemonLock(1, 0);

        expect(lockHandle).not.toBeNull();
        expect(readFileSync(mockConfiguration.daemonLockFile, 'utf-8')).toBe(String(process.pid));
        expect(existsSync(`${mockConfiguration.daemonLockFile}.${process.pid}.tmp`)).toBe(false);
        await releaseDaemonLock(lockHandle!);
    });

    it('does not clear a lock held by a live process', async () => {
        writeFileSync(mockConfiguration.daemonLockFile, String(process.pid), 'utf-8');

        const lockHandle = await acquireDaemonLock(1, 0);

        expect(lockHandle).toBeNull();
        expect(readFileSync(mockConfiguration.daemonLockFile, 'utf-8')).toBe(String(process.pid));
    });
});

describe('clearDaemonState with an owner pid', () => {
    let testDir: string;

    beforeEach(() => {
        testDir = mkdtempSync(join(tmpdir(), 'happy-daemon-state-'));
        mockConfiguration.daemonLockFile = join(testDir, 'daemon.state.json.lock');
        mockConfiguration.daemonStateFile = join(testDir, 'daemon.state.json');
    });

    afterEach(() => {
        rmSync(testDir, { recursive: true, force: true });
    });

    it('leaves a successor daemon\'s state and lock alone', async () => {
        writeFileSync(mockConfiguration.daemonStateFile, JSON.stringify({ pid: 222, httpPort: 1, startTime: 'x', startedWithCliVersion: '1' }));
        writeFileSync(mockConfiguration.daemonLockFile, '222');

        await clearDaemonState(111);

        expect(existsSync(mockConfiguration.daemonStateFile)).toBe(true);
        expect(existsSync(mockConfiguration.daemonLockFile)).toBe(true);
    });

    it('removes its own state and lock', async () => {
        writeFileSync(mockConfiguration.daemonStateFile, JSON.stringify({ pid: 111, httpPort: 1, startTime: 'x', startedWithCliVersion: '1' }));
        writeFileSync(mockConfiguration.daemonLockFile, '111');

        await clearDaemonState(111);

        expect(existsSync(mockConfiguration.daemonStateFile)).toBe(false);
        expect(existsSync(mockConfiguration.daemonLockFile)).toBe(false);
    });

    it('without an owner still clears unconditionally (stale cleanup)', async () => {
        writeFileSync(mockConfiguration.daemonStateFile, JSON.stringify({ pid: 222, httpPort: 1, startTime: 'x', startedWithCliVersion: '1' }));
        writeFileSync(mockConfiguration.daemonLockFile, '222');

        await clearDaemonState();

        expect(existsSync(mockConfiguration.daemonStateFile)).toBe(false);
        expect(existsSync(mockConfiguration.daemonLockFile)).toBe(false);
    });
});

describe('persisted sessions', () => {
    it('keeps a session however long ago it started: its process may still be running, or asleep', () => {
        const dir = mkdtempSync(join(tmpdir(), 'happy-sessions-'));
        mockConfiguration.sessionsFile = join(dir, 'sessions.json');
        const monthOld = { encryptionKey: 'k', encryptionVariant: 'legacy', savedAt: Date.now() - 32 * 24 * 60 * 60 * 1000 };
        writeFileSync(mockConfiguration.sessionsFile, JSON.stringify({ sessions: { old: monthOld } }));

        expect(readPersistedSessions()).toEqual({ old: monthOld });
        rmSync(dir, { recursive: true, force: true });
    });
});

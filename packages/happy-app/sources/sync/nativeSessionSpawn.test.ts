import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({
    invoke: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke }));

const NATIVE_SESSION_RS = join(__dirname, '../../src-tauri/src/native_session.rs');

function notLocalWireValue(): string {
    const source = readFileSync(NATIVE_SESSION_RS, 'utf8');
    const explicit = source.match(/#\[serde\(rename\s*=\s*"([^"]+)"\)\]\s*NotLocal\b/);
    if (explicit) return explicit[1];
    if (!/NotLocal\b/.test(source)) {
        throw new Error('NotLocal variant not found in native_session.rs');
    }
    return 'notLocal';
}

const NOT_LOCAL_WIRE_VALUE = notLocalWireValue();

describe('tryNativeSessionSpawn', () => {
    beforeEach(() => {
        invoke.mockReset();
        vi.unstubAllGlobals();
    });

    it('does nothing outside Tauri', async () => {
        const { tryNativeSessionSpawn } = await import('./nativeSessionSpawn');
        await expect(tryNativeSessionSpawn({ machineId: 'local', directory: '/repo' })).resolves.toBeNull();
        expect(invoke).not.toHaveBeenCalled();
    });

    it('returns null when native validation identifies a remote machine', async () => {
        vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
        invoke.mockResolvedValue({ type: NOT_LOCAL_WIRE_VALUE });
        const { tryNativeSessionSpawn } = await import('./nativeSessionSpawn');
        await expect(tryNativeSessionSpawn({ machineId: 'remote', directory: '/repo' })).resolves.toBeNull();
    });

    it('passes the complete request without trusting synced executable paths', async () => {
        vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
        invoke.mockResolvedValue({ type: 'success', sessionId: 'session-1' });
        const { tryNativeSessionSpawn } = await import('./nativeSessionSpawn');
        const options = {
            machineId: 'local',
            directory: '/Users/test/projects/acme',
            agent: 'claude' as const,
            permissionMode: 'bypassPermissions',
            modelMode: 'opus',
            effortLevel: 'high',
        };

        await expect(tryNativeSessionSpawn(options)).resolves.toEqual({ type: 'success', sessionId: 'session-1' });
        expect(invoke).toHaveBeenCalledWith('spawn_local_session', {
            request: expect.objectContaining({
                ...options,
            }),
        });
    });

    it('turns invoke failures into a terminal error to avoid duplicate starts', async () => {
        vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
        invoke.mockRejectedValue(new Error('bridge closed'));
        const { tryNativeSessionSpawn } = await import('./nativeSessionSpawn');
        await expect(tryNativeSessionSpawn({ machineId: 'local', directory: '/repo' })).resolves.toEqual({
            type: 'error',
            errorMessage: 'bridge closed',
        });
    });
});

describe('notLocal wire contract', () => {
    it('matches the literal tryNativeSessionSpawn compares against', () => {
        const source = readFileSync(join(__dirname, 'nativeSessionSpawn.ts'), 'utf8');
        const compared = source.match(/result\.type\s*===\s*'([^']+)'/);
        expect(compared, 'no result.type comparison found').not.toBeNull();
        expect(compared![1]).toBe(NOT_LOCAL_WIRE_VALUE);
    });

    it('is a value the declared union admits', () => {
        const source = readFileSync(join(__dirname, 'nativeSessionSpawn.ts'), 'utf8');
        expect(source).toContain(`{ type: '${NOT_LOCAL_WIRE_VALUE}' }`);
    });
});

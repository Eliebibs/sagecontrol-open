import { beforeEach, describe, expect, it, vi } from 'vitest';

const { machineRPC, tryNativeSessionSpawn, getState } = vi.hoisted(() => ({
    machineRPC: vi.fn(),
    tryNativeSessionSpawn: vi.fn(),
    getState: vi.fn(),
}));

vi.mock('./apiSocket', () => ({ apiSocket: { machineRPC } }));
vi.mock('./sync', () => ({ sync: {} }));
vi.mock('./storage', () => ({ storage: { getState } }));
vi.mock('./nativeSessionSpawn', () => ({ tryNativeSessionSpawn }));

describe('machineSpawnNewSession desktop routing', () => {
    beforeEach(() => {
        machineRPC.mockReset();
        tryNativeSessionSpawn.mockReset();
        getState.mockReturnValue({
            machines: {
                local: { metadata: { happyHomeDir: '/happy', happyLibDir: '/cli' } },
            },
        });
    });

    it('uses the native result for the local signed desktop path', async () => {
        tryNativeSessionSpawn.mockResolvedValue({ type: 'success', sessionId: 'native-session' });
        const { machineSpawnNewSession } = await import('./ops');

        const result = await machineSpawnNewSession({
            machineId: 'local',
            directory: '/Users/test/projects/acme',
            agent: 'claude',
        });

        expect(result).toEqual({ type: 'success', sessionId: 'native-session' });
        expect(machineRPC).not.toHaveBeenCalled();
    });

    it('keeps daemon RPC for a remote machine', async () => {
        tryNativeSessionSpawn.mockResolvedValue(null);
        machineRPC.mockResolvedValue({ type: 'success', sessionId: 'remote-session' });
        const { machineSpawnNewSession } = await import('./ops');

        const result = await machineSpawnNewSession({
            machineId: 'remote',
            directory: '/repo/acme',
            agent: 'claude',
        });

        expect(result).toEqual({ type: 'success', sessionId: 'remote-session' });
        expect(machineRPC).toHaveBeenCalledTimes(1);
    });

    it('does not fall back after a native launch error', async () => {
        tryNativeSessionSpawn.mockResolvedValue({ type: 'error', errorMessage: 'native failed' });
        const { machineSpawnNewSession } = await import('./ops');

        const result = await machineSpawnNewSession({
            machineId: 'local',
            directory: '/Users/test/projects/acme',
        });

        expect(result).toEqual({ type: 'error', errorMessage: 'native failed' });
        expect(machineRPC).not.toHaveBeenCalled();
    });
});

import { describe, expect, it, vi } from 'vitest';

const { machineRPC } = vi.hoisted(() => ({ machineRPC: vi.fn() }));
vi.mock('./apiSocket', () => ({ apiSocket: { machineRPC } }));
vi.mock('./sync', () => ({ sync: {} }));
vi.mock('./storage', () => ({ storage: { getState: vi.fn() } }));
vi.mock('./nativeSessionSpawn', () => ({ tryNativeSessionSpawn: async () => null }));

describe('machineSpawnNewSession daemon error propagation', () => {
    it('returns an actionable error when the process exits before its webhook', async () => {
        const error = 'Session process 52459 exited before its webhook';
        machineRPC.mockResolvedValue({ error });
        const { machineSpawnNewSession } = await import('./ops');
        const result = await machineSpawnNewSession({ machineId: 'dev', directory: '/repo', agent: 'codex' });
        expect(result).toEqual({ type: 'error', errorMessage: error });
    });

    it.each([
        { type: 'success', sessionId: 'dev-session' },
        { type: 'requestToApproveDirectoryCreation', directory: '/repo/new' },
        { type: 'error', errorMessage: 'Agent unavailable' },
    ])('preserves a typed daemon result: $type', async (response) => {
        machineRPC.mockResolvedValue(response);
        const { machineSpawnNewSession } = await import('./ops');
        const result = await machineSpawnNewSession({ machineId: 'dev', directory: '/repo', agent: 'codex' });
        expect(result).toEqual(response);
    });
});

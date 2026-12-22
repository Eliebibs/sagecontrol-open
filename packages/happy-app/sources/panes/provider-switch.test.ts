import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ machineRPC: vi.fn(), sessionRPC: vi.fn(), refresh: vi.fn(), updateModes: vi.fn(), abort: vi.fn() }));
vi.mock('@/sync/apiSocket', () => ({ apiSocket: mock }));
vi.mock('@/sync/storage', () => ({ storage: { getState: () => ({ sessions: { chat: { thinking: false } }, updateSessionAgentModes: mock.updateModes }) } }));
vi.mock('@/sync/sync', () => ({ sync: { refreshSessions: mock.refresh } }));
vi.mock('@/sync/ops', () => ({ sessionAbort: mock.abort }));
import { switchProviderInPlace } from './provider-switch';

beforeEach(() => vi.clearAllMocks());
describe('same-chat provider switching', () => {
    it('verifies context and retains the same chat without sending a synthetic user turn', async () => {
        mock.machineRPC.mockResolvedValue({ ok: true, state: 'ready', digest: 'hash' });
        mock.sessionRPC.mockResolvedValue({ digest: 'hash', provider: 'codex' });
        await expect(switchProviderInPlace('machine', 'chat', 'codex')).resolves.toBe('chat');
        expect(mock.sessionRPC).toHaveBeenCalledWith('chat', 'provider-context-ready', {});
        expect(mock.updateModes).toHaveBeenCalledWith('chat', { modelMode: null, effortLevel: null, permissionMode: null });
    });
    it('rejects a missing or wrong context receipt', async () => {
        mock.machineRPC.mockResolvedValue({ ok: true, state: 'ready', digest: 'expected' });
        mock.sessionRPC.mockResolvedValue({ digest: 'wrong', provider: 'codex' });
        await expect(switchProviderInPlace('machine', 'chat', 'codex')).rejects.toThrow('expected context');
        expect(mock.updateModes).not.toHaveBeenCalled();
    });
    it('surfaces daemon failure instead of silently navigating to an empty session', async () => {
        mock.machineRPC.mockResolvedValue({ ok: false, state: 'failed', error: 'Original provider restored' });
        await expect(switchProviderInPlace('machine', 'chat', 'codex')).rejects.toThrow('Original provider restored');
        expect(mock.sessionRPC).not.toHaveBeenCalled();
    });
});

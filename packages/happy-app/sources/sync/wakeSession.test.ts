import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
    Platform: { OS: 'web', select: (o: Record<string, unknown>) => o.web ?? o.default },
    Dimensions: { get: () => ({ width: 1920, height: 1080, scale: 1, fontScale: 1 }) },
}));

vi.mock('@/text', () => ({ t: (key: string) => key }));

const rpc = vi.hoisted(() => ({ machineRPC: vi.fn(async () => ({ type: 'success', sessionId: 's1' })) }));
vi.mock('./apiSocket', () => ({ apiSocket: rpc }));

const state = vi.hoisted(() => ({ machines: {} as Record<string, unknown>, settings: {} }));
vi.mock('./storage', () => ({ storage: { getState: () => state } }));
vi.mock('./messageMeta', () => ({ resolveMessageModeMeta: () => ({ model: 'opus', permissionMode: 'default' }) }));

import { wakeSession } from './wakeSession';

const session = (over: Record<string, unknown> = {}) => ({
    id: 's1',
    presence: 'offline',
    metadata: { machineId: 'm1', claudeSessionId: 'c1' },
    ...over,
} as never);

beforeEach(() => {
    rpc.machineRPC.mockClear();
    state.machines = { m1: { id: 'm1', active: true, activeAt: Date.now() } };
});

describe('wakeSession', () => {
    it('wakes a sleeping agent, carrying its model and permission mode', async () => {
        wakeSession(session());
        expect(rpc.machineRPC).toHaveBeenCalledWith('m1', 'resume-happy-session',
            { sessionId: 's1', model: 'opus', permissionMode: 'default' });
    });

    it('collapses a burst onto one wake, then allows a later one', async () => {
        wakeSession(session()); wakeSession(session()); wakeSession(session());
        expect(rpc.machineRPC).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => { wakeSession(session()); expect(rpc.machineRPC).toHaveBeenCalledTimes(2); });
    });

    it('leaves a live agent alone', () => {
        wakeSession(session({ presence: 'online' }));
        expect(rpc.machineRPC).not.toHaveBeenCalled();
    });

    it('does not try when nothing could answer: no machine, no resumable id, machine offline', () => {
        wakeSession(session({ metadata: { claudeSessionId: 'c1' } }));
        wakeSession(session({ metadata: { machineId: 'm1' } }));
        state.machines = { m1: { id: 'm1', active: false, activeAt: 0 } };
        wakeSession(session());
        expect(rpc.machineRPC).not.toHaveBeenCalled();
    });
});

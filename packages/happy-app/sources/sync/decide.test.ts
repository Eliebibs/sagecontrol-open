import { beforeEach, describe, expect, it, vi } from 'vitest';

const sessions: Record<string, any> = {};
const { sessionAllow, sessionDeny, sessionSetAgentModes } = vi.hoisted(() => ({
    sessionAllow: vi.fn(async (..._a: unknown[]) => {}),
    sessionDeny: vi.fn(async (..._a: unknown[]) => {}),
    sessionSetAgentModes: vi.fn(),
}));

vi.mock('@/sync/storage', () => ({ storage: { getState: () => ({ sessions }) } }));
vi.mock('@/sync/ops', () => ({ sessionAllow, sessionDeny, sessionSetAgentModes }));

import { decidePermission } from './decide';

function seed(id: string, flavor: string, tool: string) {
    sessions[id] = { metadata: { flavor }, agentState: { requests: { r1: { tool } } } };
}

describe('decidePermission', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        for (const k of Object.keys(sessions)) delete sessions[k];
    });

    it('claude allow/deny use the plain calls', async () => {
        seed('s', 'claude', 'Bash');
        await decidePermission({ sessionId: 's', requestId: 'r1', decision: 'allow' });
        expect(sessionAllow).toHaveBeenCalledWith('s', 'r1');
        await decidePermission({ sessionId: 's', requestId: 'r1', decision: 'deny' });
        expect(sessionDeny).toHaveBeenCalledWith('s', 'r1');
        expect(sessionSetAgentModes).not.toHaveBeenCalled();
    });

    it('codex sessions use approved / abort', async () => {
        seed('c', 'codex', 'CodexBash');
        await decidePermission({ sessionId: 'c', requestId: 'r1', decision: 'allow' });
        expect(sessionAllow).toHaveBeenCalledWith('c', 'r1', undefined, undefined, 'approved');
        await decidePermission({ sessionId: 'c', requestId: 'r1', decision: 'deny' });
        expect(sessionDeny).toHaveBeenCalledWith('c', 'r1', undefined, undefined, 'abort');
    });

    it('uses the notification provider when the session is not loaded', async () => {
        await decidePermission({ sessionId: 'gone', requestId: 'r9', decision: 'deny', provider: 'codex' });
        expect(sessionDeny).toHaveBeenCalledWith('gone', 'r9', undefined, undefined, 'abort');
    });

    it('exit_plan_mode approval resets permission mode to default', async () => {
        seed('p', 'claude', 'exit_plan_mode');
        await decidePermission({ sessionId: 'p', requestId: 'r1', decision: 'allow' });
        expect(sessionSetAgentModes).toHaveBeenCalledWith('p', { permissionMode: 'default' });
    });

    it('exit_plan_mode deny does not touch the mode', async () => {
        seed('p', 'claude', 'ExitPlanMode');
        await decidePermission({ sessionId: 'p', requestId: 'r1', decision: 'deny' });
        expect(sessionSetAgentModes).not.toHaveBeenCalled();
    });
});

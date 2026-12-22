import { beforeEach, describe, expect, it, vi } from 'vitest';

const { machineSpawnNewSession, sendMessage, refreshSessions } = vi.hoisted(() => ({
    machineSpawnNewSession: vi.fn<(...a: any[]) => Promise<any>>(async () => ({ type: 'success', sessionId: 'codex-1' })),
    sendMessage: vi.fn<(...a: any[]) => Promise<any>>(async () => {}),
    refreshSessions: vi.fn(async () => {}),
}));

vi.mock('@/modal', () => ({ Modal: { alert: vi.fn(), confirm: vi.fn(async () => true), prompt: vi.fn() } }));
vi.mock('@/sync/ops', () => ({ machineSpawnNewSession }));
vi.mock('@/sync/sync', () => ({ sync: { sendMessage, refreshSessions } }));

const sessions: Record<string, any> = {};
const machines: Record<string, any> = {};
vi.mock('@/sync/storage', () => ({
    storage: { getState: () => ({ sessions, sessionMessages: {}, machines }) },
}));
vi.mock('./panePersistence', () => ({
    loadPaneLayout: () => null, savePaneLayout: () => {}, hasRunOnce: () => true, markRunOnce: () => {},
}));
vi.mock('@/utils/machineUtils', () => ({ isMachineOnline: (m: any) => m?.online !== false }));

import { retryPromptOnAgent } from './retryOnAgent';

const PROMPT = 'summarise the release notes and draft a reply';

beforeEach(() => {
    vi.clearAllMocks();
    machineSpawnNewSession.mockResolvedValue({ type: 'success', sessionId: 'codex-1' });
    for (const k of Object.keys(sessions)) delete sessions[k];
    for (const k of Object.keys(machines)) delete machines[k];
    sessions['failed-1'] = { metadata: { machineId: 'mac-mini', path: '/repos/acme', flavor: 'claude' } };
    machines['mac-mini'] = { online: true };
});

describe('retryPromptOnAgent', () => {
    it('starts the other agent in the same directory and sends the prompt', async () => {
        const result = await retryPromptOnAgent('failed-1', 'codex', PROMPT);

        expect(result).toEqual({ type: 'started', sessionId: 'codex-1' });
        expect(machineSpawnNewSession).toHaveBeenCalledWith({
            machineId: 'mac-mini',
            directory: '/repos/acme',
            agent: 'codex',
        });
        expect(sendMessage).toHaveBeenCalledWith('codex-1', PROMPT);
    });

    it('registers the new session locally before sending', async () => {
        const order: string[] = [];
        refreshSessions.mockImplementation(async () => { order.push('refresh'); });
        sendMessage.mockImplementation(async () => { order.push('send'); });

        await retryPromptOnAgent('failed-1', 'codex', PROMPT);

        expect(order).toEqual(['refresh', 'send']);
    });

    it('refuses when the prompt is empty rather than opening a blank chat', async () => {
        const result = await retryPromptOnAgent('failed-1', 'codex', '   ');

        expect(result.type).toBe('failed');
        expect(machineSpawnNewSession).not.toHaveBeenCalled();
    });

    it('refuses when the session has no machine or directory', async () => {
        sessions['orphan'] = { metadata: {} };

        const result = await retryPromptOnAgent('orphan', 'codex', PROMPT);

        expect(result.type).toBe('failed');
        expect(machineSpawnNewSession).not.toHaveBeenCalled();
    });

    it('refuses when the machine is offline', async () => {
        machines['mac-mini'] = { online: false };

        const result = await retryPromptOnAgent('failed-1', 'codex', PROMPT);

        expect(result.type).toBe('failed');
        expect(machineSpawnNewSession).not.toHaveBeenCalled();
    });

    it('surfaces the spawn error instead of pretending it started', async () => {
        machineSpawnNewSession.mockResolvedValue({ type: 'error', errorMessage: 'daemon offline' });

        const result = await retryPromptOnAgent('failed-1', 'codex', PROMPT);

        expect(result).toEqual({ type: 'failed', reason: 'daemon offline' });
        expect(sendMessage).not.toHaveBeenCalled();
    });

    it('reports a thrown RPC failure as a failure, not a crash', async () => {
        machineSpawnNewSession.mockRejectedValue(new Error('socket closed'));

        const result = await retryPromptOnAgent('failed-1', 'codex', PROMPT);

        expect(result).toEqual({ type: 'failed', reason: 'socket closed' });
    });

    it('trims the prompt it forwards', async () => {
        await retryPromptOnAgent('failed-1', 'codex', `  ${PROMPT}\n`);

        expect(sendMessage).toHaveBeenCalledWith('codex-1', PROMPT);
    });
});

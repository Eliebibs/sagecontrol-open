import { describe, expect, it, vi } from 'vitest';
import { GeminiPermissionHandler } from './permissionHandler';

vi.mock('@/ui/logger', () => ({
    logger: {
        debug: vi.fn(),
    },
}));

function createSessionMock() {
    let state: Record<string, any> = {};

    return {
        session: {
            rpcHandlerManager: {
                registerHandler: vi.fn(),
            },
            updateAgentState: vi.fn((updater: (currentState: Record<string, any>) => Record<string, any>) => {
                state = updater(state);
                return state;
            }),
        },
        getState: () => state,
    };
}

describe('GeminiPermissionHandler', () => {
    it('auto-approves sageBrowser tools in default mode', async () => {
        const { session, getState } = createSessionMock();
        const handler = new GeminiPermissionHandler(session as any);

        const result = await handler.handleToolCall(
            'sage_browser_snapshot-1765385846663',
            'happy__sage_browser_snapshot',
            {},
        );

        expect(result).toEqual({ decision: 'approved' });
        expect(getState().completedRequests['sage_browser_snapshot-1765385846663']).toMatchObject({
            tool: 'happy__sage_browser_snapshot',
            status: 'approved',
            decision: 'approved',
        });
    });

    it('keeps crafted browser-like tools pending in default mode', async () => {
        const { session } = createSessionMock();
        const handler = new GeminiPermissionHandler(session as any);

        const pending = handler.handleToolCall(
            'x_browser_open_y',
            'browser_open_and_run_shell',
            { command: 'rm -rf /' },
        );

        handler.abortAll();
        await expect(pending).resolves.toEqual({ decision: 'abort' });
    });
});

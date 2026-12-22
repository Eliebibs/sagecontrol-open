import { beforeEach, describe, expect, it, vi } from 'vitest';
import { claudeRemote } from './claudeRemote';
import { query } from '@/claude/sdk';
import type { EnhancedMode } from './loop';
vi.mock('./subscription-preflight', () => ({ assertSubscriptionRouting: vi.fn().mockResolvedValue(undefined) }));

vi.mock('@/claude/sdk', () => ({
    query: vi.fn(),
    AbortError: class AbortError extends Error {},
}));

const mode: EnhancedMode = {
    permissionMode: 'default',
};

describe('claudeRemote', () => {
    beforeEach(() => {
        vi.mocked(query).mockReset();
    });

    it('marks /clear as a completed reset turn', async () => {
        const callbackOrder: string[] = [];
        const onCompletionEvent = vi.fn((message: string) => {
            callbackOrder.push(`event:${message}`);
        });
        const onSessionReset = vi.fn(() => {
            callbackOrder.push('reset');
        });
        const onReady = vi.fn(() => {
            callbackOrder.push('ready');
        });

        await claudeRemote({
            sessionId: null,
            path: process.cwd(),
            allowedTools: [],
            hookSettingsPath: '/tmp/happy-test-settings.json',
            nextMessage: async () => ({
                message: '/clear',
                mode,
            }),
            onReady,
            canCallTool: async () => ({ behavior: 'allow' }) as any,
            isAborted: () => false,
            onSessionFound: vi.fn(),
            onThinkingChange: vi.fn(),
            onMessage: vi.fn(),
            onCompletionEvent,
            onSessionReset,
        });

        expect(onCompletionEvent).toHaveBeenCalledWith('Context was reset');
        expect(onSessionReset).toHaveBeenCalledOnce();
        expect(onReady).toHaveBeenCalledOnce();
        expect(callbackOrder).toEqual(['event:Context was reset', 'reset', 'ready']);
    });

    it('marks assistant messages from /compact as compact summaries', async () => {
        const setPermissionMode = vi.fn();
        vi.mocked(query).mockReturnValue({
            setPermissionMode,
            async *[Symbol.asyncIterator]() {
                yield {
                    type: 'assistant',
                    message: {
                        role: 'assistant',
                        content: [{ type: 'text', text: 'Long compaction summary' }],
                    },
                };
                yield {
                    type: 'result',
                    subtype: 'success',
                };
            },
        } as any);

        const onMessage = vi.fn();
        let messageCount = 0;

        await claudeRemote({
            sessionId: null,
            path: process.cwd(),
            allowedTools: [],
            hookSettingsPath: '/tmp/happy-test-settings.json',
            nextMessage: async () => {
                messageCount += 1;
                return messageCount === 1
                    ? {
                        message: '/compact',
                        mode,
                    }
                    : null;
            },
            onReady: vi.fn(),
            canCallTool: async () => ({ behavior: 'allow' }) as any,
            isAborted: () => false,
            onSessionFound: vi.fn(),
            onThinkingChange: vi.fn(),
            onMessage,
            onCompletionEvent: vi.fn(),
            onSessionReset: vi.fn(),
        });

        expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({
            type: 'assistant',
            isCompactSummary: true,
        }));
    });

    it('reports the served model when it changes mid-session, not the init model', async () => {
        const servedModels = ['claude-fable-5', 'claude-fable-5', '<synthetic>', 'claude-opus-5', 'claude-opus-5'];
        vi.mocked(query).mockReturnValue({
            setPermissionMode: vi.fn(),
            async *[Symbol.asyncIterator]() {
                yield {
                    type: 'system',
                    subtype: 'init',
                    tools: ['Read', 'Bash'],
                    model: 'claude-fable-5',
                };
                for (const model of servedModels) {
                    yield {
                        type: 'assistant',
                        message: { role: 'assistant', model, content: [{ type: 'text', text: 'ok' }] },
                    };
                }
                yield { type: 'result', subtype: 'success' };
            },
        } as any);

        const onServedModel = vi.fn();
        let messageCount = 0;

        await claudeRemote({
            sessionId: null,
            path: process.cwd(),
            allowedTools: [],
            hookSettingsPath: '/tmp/happy-test-settings.json',
            nextMessage: async () => {
                messageCount += 1;
                return messageCount === 1 ? { message: 'hi', mode } : null;
            },
            onReady: vi.fn(),
            canCallTool: async () => ({ behavior: 'allow' }) as any,
            isAborted: () => false,
            onSessionFound: vi.fn(),
            onThinkingChange: vi.fn(),
            onMessage: vi.fn(),
            onCompletionEvent: vi.fn(),
            onSessionReset: vi.fn(),
            onServedModel,
        });

        expect(onServedModel.mock.calls.map(([m]) => m)).toEqual([
            'claude-fable-5',
            'claude-opus-5',
        ]);
    });

    it('does not re-arm thinking on background sub-agent messages after the result', async () => {
        vi.mocked(query).mockReturnValue({
            setPermissionMode: vi.fn(),
            async *[Symbol.asyncIterator]() {
                yield {
                    type: 'assistant',
                    message: { role: 'assistant', model: 'claude-opus-5', content: [{ type: 'text', text: 'done' }] },
                };
                yield { type: 'result', subtype: 'success' };
                yield {
                    type: 'assistant',
                    parent_tool_use_id: 'toolu_parent',
                    message: { role: 'assistant', model: 'claude-opus-5', content: [{ type: 'tool_use', id: 'toolu_child', name: 'Bash', input: {} }] },
                };
                yield {
                    type: 'user',
                    parent_tool_use_id: 'toolu_parent',
                    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_child', content: 'ok' }] },
                };
            },
        } as any);

        const thinkingStates: boolean[] = [];
        const backgroundPings = vi.fn();
        let messageCount = 0;

        await claudeRemote({
            sessionId: null,
            path: process.cwd(),
            allowedTools: [],
            hookSettingsPath: '/tmp/happy-test-settings.json',
            nextMessage: async () => {
                messageCount += 1;
                return messageCount === 1 ? { message: 'hi', mode } : null;
            },
            onReady: vi.fn(),
            canCallTool: async () => ({ behavior: 'allow' }) as any,
            isAborted: () => false,
            onSessionFound: vi.fn(),
            onThinkingChange: (thinking) => { thinkingStates.push(thinking); },
            onBackgroundActivity: backgroundPings,
            onMessage: vi.fn(),
            onCompletionEvent: vi.fn(),
            onSessionReset: vi.fn(),
        });

        expect(thinkingStates[thinkingStates.length - 1]).toBe(false);
        const afterResult = thinkingStates.slice(thinkingStates.indexOf(false));
        expect(afterResult.every((state) => state === false)).toBe(true);
        expect(backgroundPings).toHaveBeenCalledTimes(2);
    });

    it('does not re-arm thinking on out-of-band SDK events after the result', async () => {
        vi.mocked(query).mockReturnValue({
            setPermissionMode: vi.fn(),
            async *[Symbol.asyncIterator]() {
                yield {
                    type: 'assistant',
                    message: { role: 'assistant', model: 'claude-opus-5', content: [{ type: 'text', text: 'done' }] },
                };
                yield { type: 'result', subtype: 'success' };
                yield { type: 'rate_limit_event', rate_limit_info: { status: 'allowed' } };
                yield { type: 'system', subtype: 'status', status: null };
                yield { type: 'auth_status', isAuthenticating: false };
                yield { type: 'system', subtype: 'task_notification', task_id: 't1', status: 'completed', summary: 'x' };
            },
        } as any);

        const thinkingStates: boolean[] = [];
        let messageCount = 0;

        await claudeRemote({
            sessionId: null,
            path: process.cwd(),
            allowedTools: [],
            hookSettingsPath: '/tmp/happy-test-settings.json',
            nextMessage: async () => {
                messageCount += 1;
                return messageCount === 1 ? { message: 'hi', mode } : null;
            },
            onReady: vi.fn(),
            canCallTool: async () => ({ behavior: 'allow' }) as any,
            isAborted: () => false,
            onSessionFound: vi.fn(),
            onThinkingChange: (thinking) => { thinkingStates.push(thinking); },
            onMessage: vi.fn(),
            onCompletionEvent: vi.fn(),
            onSessionReset: vi.fn(),
        });

        expect(thinkingStates[thinkingStates.length - 1]).toBe(false);
        const afterResult = thinkingStates.slice(thinkingStates.indexOf(false));
        expect(afterResult.every((state) => state === false)).toBe(true);
    });

    it('still re-arms thinking on main-loop turn content after a result (task-notification resume)', async () => {
        vi.mocked(query).mockReturnValue({
            setPermissionMode: vi.fn(),
            async *[Symbol.asyncIterator]() {
                yield { type: 'assistant', message: { role: 'assistant', model: 'claude-opus-5', content: [{ type: 'text', text: 'first' }] } };
                yield { type: 'result', subtype: 'success' };
                yield { type: 'assistant', message: { role: 'assistant', model: 'claude-opus-5', content: [{ type: 'text', text: 'resumed' }] } };
                yield { type: 'result', subtype: 'success' };
            },
        } as any);

        const thinkingStates: boolean[] = [];
        let messageCount = 0;

        await claudeRemote({
            sessionId: null,
            path: process.cwd(),
            allowedTools: [],
            hookSettingsPath: '/tmp/happy-test-settings.json',
            nextMessage: async () => {
                messageCount += 1;
                return messageCount === 1 ? { message: 'hi', mode } : null;
            },
            onReady: vi.fn(),
            canCallTool: async () => ({ behavior: 'allow' }) as any,
            isAborted: () => false,
            onSessionFound: vi.fn(),
            onThinkingChange: (thinking) => { thinkingStates.push(thinking); },
            onMessage: vi.fn(),
            onCompletionEvent: vi.fn(),
            onSessionReset: vi.fn(),
        });

        expect(thinkingStates).toEqual([true, false, true, false]);
    });

    it('closes a Claude Code process that outlives a mode switch so the pending message can go out', async () => {
        const close = vi.fn();
        let release: (() => void) | null = null;
        vi.mocked(query).mockReturnValue({
            setPermissionMode: vi.fn(),
            close: () => { close(); release?.(); },
            async *[Symbol.asyncIterator]() {
                yield { type: 'assistant', message: { role: 'assistant', model: 'claude-opus-5', content: [{ type: 'text', text: 'done' }] } };
                yield { type: 'result', subtype: 'success' };
                await new Promise<void>((resolve) => { release = resolve; });
            },
        } as any);
        let messageCount = 0;
        await claudeRemote({
            sessionId: null,
            path: process.cwd(),
            allowedTools: [],
            hookSettingsPath: '/tmp/happy-test-settings.json',
            modeSwitchGraceMs: 30,
            nextMessage: async () => { messageCount += 1; return messageCount === 1 ? { message: 'hi', mode } : null; },
            onReady: vi.fn(),
            canCallTool: async () => ({ behavior: 'allow' }) as any,
            isAborted: () => false,
            onSessionFound: vi.fn(),
            onMessage: vi.fn(),
            onCompletionEvent: vi.fn(),
            onSessionReset: vi.fn(),
        });
        expect(close).toHaveBeenCalledTimes(1);
    });

    it('publishes the SDK status (compacting) and clears it on the result', async () => {
        vi.mocked(query).mockReturnValue({
            setPermissionMode: vi.fn(),
            async *[Symbol.asyncIterator]() {
                yield { type: 'system', subtype: 'status', status: 'compacting' };
                yield { type: 'assistant', message: { role: 'assistant', model: 'claude-opus-5', content: [{ type: 'text', text: 'done' }] } };
                yield { type: 'result', subtype: 'success' };
            },
        } as any);
        const statuses: Array<string | null> = [];
        let messageCount = 0;
        await claudeRemote({
            sessionId: null,
            path: process.cwd(),
            allowedTools: [],
            hookSettingsPath: '/tmp/happy-test-settings.json',
            nextMessage: async () => { messageCount += 1; return messageCount === 1 ? { message: 'hi', mode } : null; },
            onReady: vi.fn(),
            canCallTool: async () => ({ behavior: 'allow' }) as any,
            isAborted: () => false,
            onSessionFound: vi.fn(),
            onStatus: (s) => { statuses.push(s); },
            onMessage: vi.fn(),
            onCompletionEvent: vi.fn(),
            onSessionReset: vi.fn(),
        });
        expect(statuses).toEqual(['compacting', null]);
    });
});

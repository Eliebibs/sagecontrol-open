import { describe, it, expect, vi } from 'vitest';
import { registerKillSessionHandler } from './registerKillSessionHandler';

type KillHandler = (params: unknown) => Promise<{ success: boolean; message: string }>;

function captureHandler() {
    const captured: { fn?: KillHandler } = {};
    const manager = {
        registerHandler: (_name: string, fn: KillHandler) => { captured.fn = fn; },
    } as unknown as Parameters<typeof registerKillSessionHandler>[0];
    const kill = vi.fn(async () => { });
    registerKillSessionHandler(manager, kill);
    const handler = captured.fn as unknown as KillHandler;
    if (!handler) throw new Error('handler was not registered');
    return { handler, kill };
}

describe('killSession pid guard', () => {
    it('ignores a kill aimed at a previous incarnation', async () => {
        const { handler, kill } = captureHandler();
        const result = await handler({ expectHostPid: process.pid + 1 });
        expect(result.success).toBe(false);
        expect(kill).not.toHaveBeenCalled();
    });

    it('kills when the pid matches this process', async () => {
        const { handler, kill } = captureHandler();
        const result = await handler({ expectHostPid: process.pid });
        expect(result.success).toBe(true);
        expect(kill).toHaveBeenCalledOnce();
    });

    it('kills unconditionally when no pid is supplied (older app)', async () => {
        const { handler, kill } = captureHandler();
        const result = await handler({});
        expect(result.success).toBe(true);
        expect(kill).toHaveBeenCalledOnce();
    });
});

import { describe, it, expect, vi, afterEach } from 'vitest';
import { startDaemonControlServer } from './controlServer';

function stubDeps(notifyAllDevices: (title: string, body: string) => void) {
    return {
        getChildren: () => [],
        stopSession: () => false,
        respawnSession: async () => ({ ok: true }),
        spawnSession: async () => ({ type: 'error', error: 'stub' }) as any,
        requestShutdown: () => { },
        onHappySessionWebhook: () => undefined,
        loopScheduler: {} as any,
        agentManager: {} as any,
        browserService: {} as any,
        notifyAllDevices,
    };
}

describe('control server /notify', () => {
    let stop: (() => Promise<void>) | null = null;

    afterEach(async () => {
        if (stop) { await stop(); stop = null; }
    });

    it('invokes the all-devices push callback with the given title and body', async () => {
        const spy = vi.fn();
        const server = await startDaemonControlServer(stubDeps(spy));
        stop = server.stop;

        const res = await fetch(`http://127.0.0.1:${server.port}/notify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: 'Build finished', body: 'sageControl v1 is green' }),
        });

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ ok: true });
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith('Build finished', 'sageControl v1 is green');
    });

    it('rejects an empty title (schema guard)', async () => {
        const spy = vi.fn();
        const server = await startDaemonControlServer(stubDeps(spy));
        stop = server.stop;

        const res = await fetch(`http://127.0.0.1:${server.port}/notify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: '', body: 'x' }),
        });

        expect(res.status).toBeGreaterThanOrEqual(400);
        expect(spy).not.toHaveBeenCalled();
    });
});

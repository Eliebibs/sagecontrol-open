import { describe, expect, it, vi } from 'vitest';
import { createStateWriter, type StateAnswer } from './stateWriter';

function harness(over: { send?: (snapshot: string, version: number) => Promise<StateAnswer> } = {}) {
    const world = { connected: true, state: 'a', version: 1, clock: 0, sent: [] as Array<{ snapshot: string; version: number; at: number }> };
    const send = over.send ?? (async (snapshot: string, version: number) => {
        world.sent.push({ snapshot, version, at: world.clock });
        return { result: 'success' as const, version: version + 1 };
    });
    const writer = createStateWriter({
        connected: () => world.connected,
        snapshot: () => world.state,
        send: (snapshot, version) => send(snapshot, version),
        version: () => world.version,
        accepted: (version) => { world.version = version; },
        minGapMs: 1000,
        retryMs: 2000,
        sleep: async (ms) => { world.clock += ms; },
        now: () => world.clock,
    });
    return { world, writer };
}

describe('state writer', () => {
    it('sends the state once and adopts the version the relay answers with', async () => {
        const { world, writer } = harness();
        await writer.request();
        expect(world.sent).toEqual([{ snapshot: 'a', version: 1, at: 0 }]);
        expect(world.version).toBe(2);
    });

    it('folds every request made during a send into ONE more send, of the newest state', async () => {
        let release!: () => void;
        const first = new Promise<void>((resolve) => { release = resolve; });
        const sent: string[] = [];
        const { world, writer } = harness({
            send: async (snapshot, version) => { sent.push(snapshot); if (sent.length === 1) await first; return { result: 'success', version: version + 1 }; },
        });
        const a = writer.request();
        for (const next of ['b', 'c', 'd', 'e']) { world.state = next; void writer.request(); }
        release();
        await a;
        expect(sent).toEqual(['a', 'e']);
    });

    it('does not send a state the relay already has', async () => {
        const { world, writer } = harness();
        await writer.request();
        await writer.request();
        await writer.request();
        expect(world.sent).toHaveLength(1);
    });

    it('spaces sends apart so a burst of changes cannot flood the socket', async () => {
        const { world, writer } = harness();
        await writer.request();
        world.state = 'b'; await writer.request();
        world.state = 'c'; await writer.request();
        expect(world.sent.map((s) => s.at)).toEqual([0, 1000, 2000]);
    });

    it('sends nothing while the socket is down, and nothing is left running', async () => {
        const { world, writer } = harness();
        world.connected = false;
        for (let i = 0; i < 500; i++) await writer.request();
        expect(world.sent).toHaveLength(0);
        world.connected = true;
        await writer.request();
        expect(world.sent).toEqual([{ snapshot: 'a', version: 1, at: 0 }]);
    });

    it('a send that dies with the socket is not retried until the socket is back', async () => {
        const send = vi.fn(async (): Promise<StateAnswer> => { throw new Error('socket has been disconnected'); });
        const { world, writer } = harness({ send });
        await writer.request();
        world.connected = false;
        for (let i = 0; i < 100; i++) await writer.request();
        expect(send).toHaveBeenCalledTimes(1);
    });

    it('a version conflict takes the relay\'s version and resends once', async () => {
        const versions: number[] = [];
        const { world, writer } = harness({
            send: async (_snapshot, version) => { versions.push(version); return version < 7 ? { result: 'version-mismatch', version: 7 } : { result: 'success', version: 8 }; },
        });
        await writer.request();
        expect(versions).toEqual([1, 7]);
        expect(world.version).toBe(8);
    });

    it('gives up on endless conflicts instead of resending forever', async () => {
        const send = vi.fn(async (_s: string, version: number): Promise<StateAnswer> => ({ result: 'version-mismatch', version: version + 1 }));
        const { writer } = harness({ send });
        await writer.request();
        expect(send).toHaveBeenCalledTimes(5);
    });
});

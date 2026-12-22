import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const state: { machines: Record<string, any> } = { machines: {} };
vi.mock('@/sync/storage', () => ({
    storage: { getState: () => ({ machines: state.machines }) },
}));
const mintToken = vi.fn();
vi.mock('@/sync/ops', () => ({ browserStreamTokenRPC: (...a: any[]) => mintToken(...a) }));

import { BrowserPaneClient, hostCandidates, isRecoverableBrowserConnectionError } from './browserClient';

const MACHINE_ID = 'machine-1';

describe('clipboard destination safety', () => {
    it('does not paste into a newly selected field after slow image acquisition', async () => {
        const client = new BrowserPaneClient(MACHINE_ID, 'tab', { onFrame: () => {}, onState: () => {}, onStatus: () => {} });
        let finish!: (content: { kind: 'text'; text: string }) => void;
        const pending = client.paste(new Promise((resolve) => { finish = resolve; }));
        client.sendInput({ kind: 'mouse', type: 'mousePressed', x: 10, y: 10 });
        finish({ kind: 'text', text: 'synthetic' });
        expect(await pending).toMatchObject({ ok: false, error: expect.stringContaining('field changed') });
    });
    it('does not replay an acquired clipboard after reconnect', async () => {
        const client = new BrowserPaneClient(MACHINE_ID, 'tab', { onFrame: () => {}, onState: () => {}, onStatus: () => {} });
        let finish!: (content: { kind: 'text'; text: string }) => void;
        const pending = client.paste(new Promise((resolve) => { finish = resolve; }));
        client.stop();
        finish({ kind: 'text', text: 'synthetic' });
        expect((await pending).ok).toBe(false);
    });
});

beforeEach(() => {
    state.machines = { [MACHINE_ID]: { metadata: { host: 'my-mac' } } };
    mintToken.mockReset();
});

describe('hostCandidates', () => {
    it('dials the daemon-reported tailnet address before any hostname', () => {
        const candidates = hostCandidates(MACHINE_ID, ['100.101.102.103']);

        expect(candidates[0]).toBe('100.101.102.103');
        expect(candidates.indexOf('100.101.102.103'))
            .toBeLessThan(candidates.indexOf('my-mac.local'));
    });

    it('preserves the daemon order and keeps hostnames as a fallback', () => {
        const candidates = hostCandidates(MACHINE_ID, ['100.101.102.103', '127.0.0.1']);

        expect(candidates.slice(0, 2)).toEqual(['100.101.102.103', '127.0.0.1']);
        expect(candidates).toContain('my-mac.local');
    });

    it('falls back to hostnames when the daemon reports nothing', () => {
        expect(hostCandidates(MACHINE_ID, undefined))
            .toEqual(['my-mac', 'my-mac.local', '127.0.0.1']);
        expect(hostCandidates(MACHINE_ID, []))
            .toEqual(['my-mac', 'my-mac.local', '127.0.0.1']);
    });

    it('never yields a duplicate or an empty host', () => {
        const candidates = hostCandidates(MACHINE_ID, ['127.0.0.1', '  ', '100.64.0.1']);

        expect(candidates).toEqual([...new Set(candidates)]);
        expect(candidates.every((host) => host.trim().length > 0)).toBe(true);
        expect(candidates.filter((host) => host === '127.0.0.1')).toHaveLength(1);
    });
});

describe('recoverable connection errors', () => {
    it('keeps startup and relay outages in the reconnecting state', () => {
        expect(isRecoverableBrowserConnectionError('Machine is still reconnecting. Try again shortly.')).toBe(true);
        expect(isRecoverableBrowserConnectionError('Socket not connected')).toBe(true);
        expect(isRecoverableBrowserConnectionError('daemon offline')).toBe(true);
    });

    it('still surfaces permanent daemon errors', () => {
        expect(isRecoverableBrowserConnectionError('Method not found')).toBe(false);
        expect(isRecoverableBrowserConnectionError('invalid stream token')).toBe(false);
    });
});

describe('visibility cycling', () => {
    function hangingMint() {
        let release!: (v: any) => void;
        mintToken.mockImplementation(() => new Promise((r) => { release = r; }));
        return { release: (v: any) => release(v) };
    }

    it('does not compound the reconnect backoff across hide/show cycles', async () => {
        const statuses: string[] = [];
        const client = new BrowserPaneClient(MACHINE_ID, 'tab-1', {
            onFrame: () => {}, onState: () => {},
            onStatus: (s) => statuses.push(s),
        });
        mintToken.mockResolvedValue({ ok: false, error: 'nope' });

        for (let i = 0; i < 5; i++) {
            client.start();
            await Promise.resolve(); await Promise.resolve();
            client.stop();
        }
        expect((client as any).reconnectDelay).toBe(500);
    });

    it('never leaves the UI on "connecting" after a superseded attempt lands', async () => {
        const statuses: string[] = [];
        const client = new BrowserPaneClient(MACHINE_ID, 'tab-1', {
            onFrame: () => {}, onState: () => {},
            onStatus: (s) => statuses.push(s),
        });

        const first = hangingMint();
        client.start();
        client.stop();

        mintToken.mockResolvedValue({ ok: false, error: 'still down' });
        client.start();
        await Promise.resolve(); await Promise.resolve();

        first.release({ ok: false, error: 'stale answer' });
        await Promise.resolve(); await Promise.resolve();

        expect(statuses.filter((s) => s === 'error').length).toBeLessThanOrEqual(1);
        client.stop();
    });

    it('recovers from a startup key race without surfacing a permanent error', async () => {
        vi.useFakeTimers();
        const statuses: string[] = [];
        const client = new BrowserPaneClient(MACHINE_ID, 'tab-1', {
            onFrame: () => {}, onState: () => {},
            onStatus: (status) => statuses.push(status),
        });
        mintToken
            .mockResolvedValueOnce({ ok: false, error: 'Machine is still reconnecting. Try again shortly.' })
            .mockResolvedValueOnce({ ok: false, error: 'daemon offline' });

        client.start();
        await vi.runAllTicks();
        await vi.advanceTimersByTimeAsync(500);

        expect(statuses).not.toContain('error');
        expect(statuses.at(-1)).toBe('connecting');
        client.stop();
        vi.useRealTimers();
    });
});

class FakeSocket {
    static OPEN = 1;
    static sockets: FakeSocket[] = [];
    readyState = 0;
    binaryType = '';
    sent: { type: string; operation?: { op: string }; id?: string }[] = [];
    onopen: (() => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    constructor(readonly url: string, readonly protocol: string) { FakeSocket.sockets.push(this); }
    send(raw: string) { this.sent.push(JSON.parse(raw)); }
    close() { this.readyState = 3; this.onclose?.(); }
    open() { this.readyState = 1; this.onopen?.(); }
    state() { this.onmessage?.({ data: JSON.stringify({ type: 'state', state: { url: 'about:blank', title: '', loading: false, canGoBack: false, canGoForward: false } }) }); }
}

describe('stream lifecycle', () => {
    const clients: BrowserPaneClient[] = [];
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('WebSocket', FakeSocket);
        FakeSocket.sockets = [];
        mintToken.mockResolvedValue({ ok: true, port: 4321, token: 'test-token', hosts: ['100.64.0.1'] });
    });
    afterEach(() => {
        clients.forEach((client) => client.stop());
        clients.length = 0;
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });
    async function start() {
        const status = vi.fn();
        const client = new BrowserPaneClient(MACHINE_ID, 'tab-1', { onFrame: vi.fn(), onState: vi.fn(), onStatus: status });
        clients.push(client);
        client.setPaneSize(390, 600);
        client.start();
        await vi.advanceTimersByTimeAsync(0);
        const socket = FakeSocket.sockets.at(-1)!;
        socket.open();
        return { client, socket, status };
    }
    it('waits for page readiness before the initial resize, with no periodic resize chase', async () => {
        const { client, socket } = await start();
        expect(client.connected).toBe(false);
        expect(socket.sent).toEqual([]);
        socket.state();
        expect(client.connected).toBe(true);
        client.setPaneSize(390, 600);
        await vi.advanceTimersByTimeAsync(1500);
        expect(socket.sent.filter((message) => message.operation?.op === 'resize')).toHaveLength(1);
    });
    it('resolves every pending operation immediately on disconnect and stop', async () => {
        const { client, socket } = await start();
        socket.state();
        const operation = client.sendOp({ op: 'back' });
        socket.close();
        expect(await operation).toMatchObject({ ok: false, error: expect.stringContaining('disconnected') });
        expect((client as unknown as { pendingOps: Map<string, unknown> }).pendingOps.size).toBe(0);
    });
    it('does not duplicate starts or keep stale in-flight sockets alive on retry', async () => {
        const { client, socket } = await start();
        client.start();
        expect(mintToken).toHaveBeenCalledTimes(1);
        client.reconnect();
        await vi.advanceTimersByTimeAsync(0);
        expect(socket.readyState).toBe(3);
        expect(FakeSocket.sockets).toHaveLength(2);
    });
    it('handles a rejected token RPC and keeps retrying', async () => {
        mintToken.mockRejectedValueOnce(new Error('daemon offline'));
        const status = vi.fn();
        const client = new BrowserPaneClient(MACHINE_ID, 'tab-1', { onFrame: vi.fn(), onState: vi.fn(), onStatus: status });
        clients.push(client);
        client.start();
        await vi.advanceTimersByTimeAsync(500);
        expect(mintToken).toHaveBeenCalledTimes(2);
        expect(FakeSocket.sockets).toHaveLength(1);
    });
    it('detects a half-open connection after heartbeat support is confirmed', async () => {
        const { socket } = await start();
        socket.state();
        socket.onmessage?.({ data: '{"type":"pong"}' });
        await vi.advanceTimersByTimeAsync(20_000);
        expect(socket.readyState).toBe(3);
        expect(mintToken).toHaveBeenCalledTimes(2);
    });
    it('claims the viewport only on an explicit fit action', async () => {
        const { client, socket } = await start();
        socket.state();
        void client.fitToPane();
        expect(socket.sent.at(-1)?.operation).toEqual({ op: 'claimViewport', width: 390, height: 600 });
    });
});

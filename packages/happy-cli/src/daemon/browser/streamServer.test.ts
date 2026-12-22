import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import { WebSocket } from 'ws';
import { BrowserService } from './service';
import { BrowserStreamServer, isAllowedPeer, reachableHosts } from './streamServer';

let dataDir: string;
let service: BrowserService;
let streamServer: BrowserStreamServer;
let pageServer: Server;
let pageUrl = '';

beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'sage-stream-test-'));
    service = new BrowserService(dataDir, () => { });
    streamServer = new BrowserStreamServer(service);
    pageServer = createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><head><title>Stream</title></head><body><h1>Frames</h1></body></html>');
    });
    await new Promise<void>((resolve) => pageServer.listen(0, '127.0.0.1', resolve));
    const address = pageServer.address();
    pageUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`;
});

afterAll(async () => {
    await streamServer.shutdown();
    await service.shutdown();
    await new Promise<void>((resolve) => pageServer.close(() => resolve()));
    rmSync(dataDir, { recursive: true, force: true });
});

async function waitFor(predicate: () => boolean, timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (predicate()) return true;
        await new Promise((r) => setTimeout(r, 25));
    }
    return predicate();
}

function connect(port: number, token: string): Promise<{ ws: WebSocket; closed: Promise<number> }> {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/`, `sage-browser.${token}`);
        const closed = new Promise<number>((res) => ws.on('close', (code) => res(code)));
        ws.on('open', () => resolve({ ws, closed }));
        ws.on('error', reject);
    });
}

describe('reachableHosts', () => {
    it('only advertises addresses the peer gate will admit', () => {
        for (const host of reachableHosts()) {
            expect(isAllowedPeer(host), `advertised ${host} but the gate refuses it`).toBe(true);
        }
    });

    it('always offers loopback, exactly once, as the same-box fallback', () => {
        const hosts = reachableHosts();
        expect(hosts).toContain('127.0.0.1');
        expect(hosts.filter((h) => h === '127.0.0.1')).toHaveLength(1);
        expect(hosts).toEqual([...new Set(hosts)]);
    });

    it('ranks a tailnet address above loopback when the machine has one', () => {
        const hosts = reachableHosts();
        const tailnet = hosts.filter((h) => h !== '127.0.0.1');
        if (tailnet.length > 0) {
            expect(hosts.indexOf(tailnet[0])).toBeLessThan(hosts.indexOf('127.0.0.1'));
        }
    });
});

describe('isAllowedPeer', () => {
    it('refuses the LAN address that caused the connecting-forever hang', () => {
        expect(isAllowedPeer('192.168.1.163')).toBe(false);
        expect(isAllowedPeer('10.0.0.5')).toBe(false);
        expect(isAllowedPeer('172.16.4.9')).toBe(false);
        expect(isAllowedPeer(undefined)).toBe(false);
    });

    it('admits loopback and the Tailscale CGNAT range', () => {
        expect(isAllowedPeer('127.0.0.1')).toBe(true);
        expect(isAllowedPeer('::ffff:127.0.0.1')).toBe(true);
        expect(isAllowedPeer('100.101.102.103')).toBe(true);
        expect(isAllowedPeer('100.64.0.1')).toBe(true);
        expect(isAllowedPeer('100.127.255.254')).toBe(true);
        expect(isAllowedPeer('100.128.0.1')).toBe(false);
        expect(isAllowedPeer('100.63.255.255')).toBe(false);
    });
});

describe('BrowserStreamServer', () => {
    it('pastes an image larger than the old 64KB socket limit without echoing its payload', async () => {
        const tabId = 'large-paste';
        await service.dispatch(tabId, { op: 'evaluate', fn: `() => {
            document.body.innerHTML = '<textarea></textarea>';
            const field = document.querySelector('textarea');
            field.onpaste = (event) => { event.preventDefault(); field.value = String(event.clipboardData.files[0].size); };
            field.focus();
        }` });
        const { port, token } = await streamServer.mintToken(tabId);
        const { ws, closed } = await connect(port, token);
        const bytes = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(100_000)]);
        try {
            const response = new Promise<unknown>((resolve) => ws.on('message', (raw, binary) => {
                if (binary) return;
                const message = JSON.parse(raw.toString());
                if (message.id === 'paste') resolve(message.result);
            }));
            ws.send(JSON.stringify({ type: 'op', id: 'paste', operation: { op: 'paste', content: { kind: 'image', mimeType: 'image/png', base64: bytes.toString('base64') } } }));
            expect(await response).toEqual({ ok: true });
            const result = await service.dispatch(tabId, { op: 'evaluate', fn: `() => document.querySelector('textarea').value` });
            expect(result.value).toBe(JSON.stringify(String(bytes.length)));
        } finally { ws.close(); await closed; }
    });

    it('mints hosts the client can dial, best-first', async () => {
        const minted = await streamServer.mintToken('stream-tab');
        expect(minted.hosts.length).toBeGreaterThan(0);
        expect(minted.hosts).toContain('127.0.0.1');
        for (const host of minted.hosts) {
            expect(isAllowedPeer(host)).toBe(true);
        }
    }, 30_000);

    it('accepts a socket on every advertised host and still refuses the LAN', async () => {
        const TAB = 'peer-gate-tab';
        for (const host of reachableHosts()) {
            const { port, token } = await streamServer.mintToken(TAB);
            const authority = host.includes(':') ? `[${host}]` : host;
            const outcome = await new Promise<string>((resolve) => {
                const ws = new WebSocket(`ws://${authority}:${port}/`, `sage-browser.${token}`);
                let opened = false;
                const timer = setTimeout(() => { ws.close(); resolve('timeout'); }, 5000);
                ws.on('open', () => { opened = true; ws.close(); });
                ws.on('close', (code) => {
                    clearTimeout(timer);
                    resolve(opened ? 'open' : `closed:${code}`);
                });
                ws.on('error', () => { clearTimeout(timer); resolve('error'); });
            });
            expect(outcome, `advertised host ${host} did not accept a socket`).toBe('open');
        }

        const lan = Object.values(networkInterfaces()).flatMap((a) => a ?? [])
            .find((e) => !e.internal && e.family === 'IPv4'
                && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(e.address));
        if (lan) {
            const { port, token } = await streamServer.mintToken(TAB);
            const code = await new Promise<number>((resolve) => {
                const ws = new WebSocket(`ws://${lan.address}:${port}/`, `sage-browser.${token}`);
                const timer = setTimeout(() => { ws.close(); resolve(-2); }, 5000);
                ws.on('close', (c) => { clearTimeout(timer); resolve(c); });
                ws.on('error', () => { clearTimeout(timer); resolve(-1); });
            });
            expect(code, 'a LAN peer must be refused by the network gate').toBe(4403);
        }
    }, 60_000);

    it('refuses a connection carrying its token in the URL instead of the subprotocol', async () => {
        const { port, token } = await streamServer.mintToken('stream-tab');
        const code = await new Promise<number>((resolve) => {
            const ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${token}`);
            ws.on('close', (closeCode) => resolve(closeCode));
            ws.on('error', () => resolve(-1));
        });
        expect(code).toBe(4401);
    }, 30_000);

    it('rejects a made-up token and a reused token', async () => {
        const { port, token } = await streamServer.mintToken('stream-tab');

        const bogus = await connect(port, 'not-a-real-token');
        expect(await bogus.closed).toBe(4401);

        const first = await connect(port, token);
        const second = await connect(port, token);
        expect(await second.closed).toBe(4401);
        first.ws.close();
        await first.closed;
    }, 60_000);

    it('streams header-prefixed JPEG frames and applies ops from the socket', async () => {
        await service.dispatch('stream-tab', { op: 'navigate', url: pageUrl });
        const { port, token } = await streamServer.mintToken('stream-tab');
        const { ws } = await connect(port, token);

        const frames: Buffer[] = [];
        const states: any[] = [];
        const results: any[] = [];
        ws.on('message', (data, isBinary) => {
            if (isBinary) {
                frames.push(data as Buffer);
                return;
            }
            const msg = JSON.parse(data.toString());
            if (msg.type === 'state') states.push(msg.state);
            if (msg.type === 'result') results.push(msg);
        });

        ws.send(JSON.stringify({ type: 'op', id: 'op-1', operation: { op: 'status' } }));
        for (let i = 0; i < 6 && frames.length === 0; i++) {
            await service.dispatch('stream-tab', { op: 'evaluate', fn: `() => { document.body.style.background = '#ab${i}'; return true; }` });
            await new Promise((r) => setTimeout(r, 300));
        }

        expect(frames.length).toBeGreaterThan(0);
        const frame = frames[0];
        const width = frame.readUInt32LE(0);
        const height = frame.readUInt32LE(4);
        expect(width).toBeGreaterThan(0);
        expect(height).toBeGreaterThan(0);
        expect(frame[8]).toBe(0xff);
        expect(frame[9]).toBe(0xd8);

        expect(results.find((r) => r.id === 'op-1')?.result?.ok).toBe(true);
        expect(states.length).toBeGreaterThan(0);

        ws.close();
        const stopped = await waitFor(() => !service.isScreencasting('stream-tab'), 10_000);
        expect(stopped, 'screencast still running after the last viewer left').toBe(true);
    }, 60_000);
});

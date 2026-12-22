import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import type { BrowserPageState } from '@slopus/happy-wire';
import { BrowserService, type ScreencastFrame } from './service';
import { BrowserStreamServer } from './streamServer';

let directory: string;
let service: BrowserService;
let streams: BrowserStreamServer;
let pages: Server;
let pageUrl: string;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(predicate: () => boolean, timeout = 10_000): Promise<void> {
    const deadline = Date.now() + timeout;
    while (!predicate() && Date.now() < deadline) await delay(25);
    expect(predicate()).toBe(true);
}

async function connect(tabId: string): Promise<WebSocket> {
    const { port, token } = await streams.mintToken(tabId);
    const socket = new WebSocket(`ws://127.0.0.1:${port}`, `sage-browser.${token}`);
    await new Promise<void>((resolve, reject) => {
        socket.once('open', resolve);
        socket.once('error', reject);
    });
    return socket;
}

async function close(socket: WebSocket): Promise<void> {
    const closed = new Promise<void>((resolve) => socket.once('close', () => resolve()));
    socket.close();
    await closed;
}

beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'sage-browser-reliability-'));
    service = new BrowserService(directory, () => { });
    streams = new BrowserStreamServer(service);
    pages = createServer((request, response) => {
        const respond = () => {
            response.writeHead(200, { 'content-type': 'text/html' });
            response.end('<html><head><title>Browser reliability</title></head><body style="height:3000px"><input aria-label="Name"><button>Click</button></body></html>');
        };
        if (request.url === '/slow') setTimeout(respond, 400);
        else respond();
    });
    await new Promise<void>((resolve) => pages.listen(0, '127.0.0.1', resolve));
    const address = pages.address();
    pageUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(async () => {
    await streams.shutdown();
    await service.shutdown();
    await new Promise<void>((resolve) => pages.close(() => resolve()));
    rmSync(directory, { recursive: true, force: true });
});

describe('cross-device browser reliability', () => {
    it('concurrent cold operations share one page and one operation queue', async () => {
        const results = await Promise.all(Array.from({ length: 8 }, () => service.dispatch('singleflight', {
            op: 'evaluate', fn: '() => { window.auditCount = (window.auditCount || 0) + 1; return window.auditCount; }',
        })));
        expect(results.map((result) => Number(result.value)).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });

    it('keeps rapid presses/releases ordered and honors held modifier snapshots', async () => {
        await service.dispatch('input-order', { op: 'navigate', url: pageUrl });
        await service.dispatch('input-order', { op: 'evaluate', fn: `() => {
            window.auditEvents = [];
            document.addEventListener('mousedown', e => window.auditEvents.push(['down', e.shiftKey, e.clientX]));
            document.addEventListener('mouseup', e => window.auditEvents.push(['up', e.shiftKey, e.clientX]));
        }` });
        await Promise.all([
            service.dispatchInput('input-order', { kind: 'mouse', type: 'mousePressed', x: 20, y: 20, modifiers: 8 }),
            service.dispatchInput('input-order', { kind: 'mouse', type: 'mouseReleased', x: 25, y: 20, modifiers: 8 }),
        ]);
        const result = await service.dispatch('input-order', { op: 'evaluate', fn: '() => window.auditEvents' });
        expect(JSON.parse(result.value!)).toEqual([['down', true, 20], ['up', true, 25]]);
        await service.dispatchInput('input-order', { kind: 'reset' });
        await service.dispatch('input-order', { op: 'evaluate', fn: '() => document.querySelector("input").focus()' });
        await service.dispatchInput('input-order', { kind: 'key', type: 'keyDown', key: 'a' });
        await service.dispatchInput('input-order', { kind: 'key', type: 'keyUp', key: 'a' });
        const typed = await service.dispatch('input-order', { op: 'evaluate', fn: '() => document.querySelector("input").value' });
        expect(JSON.parse(typed.value!)).toBe('a');
    });

    it('reports actual back/forward history and navigation loading', async () => {
        await service.dispatch('history', { op: 'navigate', url: `${pageUrl}/one` });
        await service.dispatch('history', { op: 'navigate', url: `${pageUrl}/two` });
        const back = await service.dispatch('history', { op: 'back' });
        expect(back.state?.canGoForward).toBe(true);
        const forward = await service.dispatch('history', { op: 'forward' });
        expect(forward.state?.canGoForward).toBe(false);
        expect(forward.state?.canGoBack).toBe(true);
        const states: BrowserPageState[] = [];
        const detach = await service.attachViewer('history', () => { }, (state) => states.push(state));
        await service.dispatch('history', { op: 'navigate', url: `${pageUrl}/slow` });
        await until(() => states.some((state) => state.loading));
        expect((await service.dispatch('history', { op: 'status' })).state?.loading).toBe(false);
        detach();
    });

    it('spectator reset/disconnect cannot release another viewer held input', async () => {
        await service.dispatch('input-owner', { op: 'navigate', url: pageUrl });
        await service.dispatch('input-owner', { op: 'evaluate', fn: `() => {
            window.auditButtons = -1;
            document.addEventListener('mousemove', event => { window.auditButtons = event.buttons; });
        }` });
        const controller = () => { };
        const spectator = () => { };
        const detachController = await service.attachViewer('input-owner', controller, () => { });
        const detachSpectator = await service.attachViewer('input-owner', spectator, () => { });
        await service.dispatchInput('input-owner', { kind: 'mouse', type: 'mousePressed', x: 20, y: 20 }, controller);
        await service.dispatchInput('input-owner', { kind: 'reset' }, spectator);
        await service.dispatchInput('input-owner', { kind: 'mouse', type: 'mouseMoved', x: 200, y: 200 }, spectator);
        detachSpectator();
        await service.dispatchInput('input-owner', { kind: 'mouse', type: 'mouseMoved', x: 30, y: 30 }, controller);
        expect((await service.dispatch('input-owner', { op: 'evaluate', fn: '() => window.auditButtons' })).value).toBe('1');
        detachController();
        await service.dispatchInput('input-owner', { kind: 'mouse', type: 'mouseMoved', x: 40, y: 40 });
        expect((await service.dispatch('input-owner', { op: 'evaluate', fn: '() => window.auditButtons' })).value).toBe('0');
    });

    it('keeps raw input responsive while an agent operation is waiting', async () => {
        await service.dispatch('responsive-input', { op: 'navigate', url: pageUrl });
        await service.dispatch('responsive-input', { op: 'evaluate', fn: '() => document.querySelector("input").focus()' });
        let finished = false;
        const wait = service.dispatch('responsive-input', { op: 'waitFor', timeSeconds: 0.5 }).then(() => { finished = true; });
        await delay(50);
        await service.dispatchInput('responsive-input', { kind: 'key', type: 'char', text: 'instant' });
        expect(finished).toBe(false);
        await wait;
        expect((await service.dispatch('responsive-input', { op: 'evaluate', fn: '() => document.querySelector("input").value' })).value).toBe('"instant"');
    });

    it('replays a static frame to a second viewer without requiring a page repaint', async () => {
        await service.dispatch('static-frame', { op: 'navigate', url: pageUrl });
        const first: ScreencastFrame[] = [];
        const detachFirst = await service.attachViewer('static-frame', (frame) => first.push(frame), () => { });
        await until(() => first.length > 0);
        await delay(200);
        const second: ScreencastFrame[] = [];
        const detachSecond = await service.attachViewer('static-frame', (frame) => second.push(frame), () => { });
        expect(second.length).toBeGreaterThan(0);
        expect(second[0].data[0]).toBe(0xff);
        detachFirst(); detachSecond();
    });

    it('explicit fit transfers ownership, ordinary resize does not, disconnect restores the next size', async () => {
        const desktop = () => { };
        const phone = () => { };
        const detachDesktop = await service.attachViewer('viewport-handoff', desktop, () => { });
        const detachPhone = await service.attachViewer('viewport-handoff', phone, () => { });
        await service.dispatchForViewer('viewport-handoff', desktop, { op: 'resize', width: 1000, height: 700 });
        await service.dispatchForViewer('viewport-handoff', phone, { op: 'resize', width: 420, height: 600 });
        expect((await service.dispatch('viewport-handoff', { op: 'status' })).state?.viewportWidth).toBe(1000);
        await service.dispatchForViewer('viewport-handoff', phone, { op: 'claimViewport', width: 420, height: 600 });
        expect((await service.dispatch('viewport-handoff', { op: 'status' })).state?.viewportWidth).toBe(420);
        detachPhone();
        expect((await service.dispatch('viewport-handoff', { op: 'status' })).state?.viewportWidth).toBe(1000);
        detachDesktop();
    });

    it('buffers the first cold-connect resize and answers ping before attachment', async () => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const attach = service.attachViewer.bind(service);
        const spy = vi.spyOn(service, 'attachViewer').mockImplementation(async (...args) => {
            await gate; return attach(...args);
        });
        const socket = await connect('cold-resize');
        const messages: { type: string; id?: string; result?: { ok: boolean; state?: BrowserPageState } }[] = [];
        socket.on('message', (raw, binary) => { if (!binary) messages.push(JSON.parse(raw.toString())); });
        socket.send(JSON.stringify({ type: 'op', id: 'first', operation: { op: 'resize', width: 640, height: 480 } }));
        socket.send(JSON.stringify({ type: 'ping' }));
        try {
            await until(() => messages.some((message) => message.type === 'pong'));
            release();
            await until(() => messages.some((message) => message.id === 'first'));
            expect(messages.find((message) => message.id === 'first')?.result?.state?.viewportWidth).toBe(640);
        } finally { release(); spy.mockRestore(); await close(socket); }
    });

    it('detaches a viewer whose socket closes while cold attachment is pending', async () => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let completed = false;
        const attach = service.attachViewer.bind(service);
        const spy = vi.spyOn(service, 'attachViewer').mockImplementation(async (...args) => {
            await gate; const detach = await attach(...args); completed = true; return detach;
        });
        const socket = await connect('cold-detach');
        await close(socket);
        await delay(50);
        release();
        try {
            await until(() => completed);
            await until(() => !service.isScreencasting('cold-detach'));
        } finally { spy.mockRestore(); }
        const viewer = () => { };
        const detach = await service.attachViewer('cold-detach', viewer, () => { });
        const fit = await service.dispatchForViewer('cold-detach', viewer, { op: 'resize', width: 680, height: 520 });
        expect(fit.state?.viewportWidth).toBe(680);
        detach();
    });

    it('singleflights concurrent first stream token mints onto one listening port', async () => {
        const server = new BrowserStreamServer(service);
        try {
            const tokens = await Promise.all(Array.from({ length: 12 }, () => server.mintToken('mint-race')));
            expect(new Set(tokens.map((result) => result.port)).size).toBe(1);
            expect(new Set(tokens.map((result) => result.token)).size).toBe(12);
        } finally { await server.shutdown(); }
    });
});

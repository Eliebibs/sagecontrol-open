import { afterAll, beforeAll, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { WebSocket } from 'ws';
import { BrowserService, type ScreencastFrame } from './service';
import { BrowserStreamServer } from './streamServer';
import { jpegSize } from './frame-size';

let directory: string;
let service: BrowserService;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'sage-viewport-test-'));
    service = new BrowserService(directory, () => { });
});

afterAll(async () => {
    await service.shutdown();
    rmSync(directory, { recursive: true, force: true });
});

it('keeps two-viewer phone/keyboard captures aligned with the authoritative CSS viewport', async () => {
    await service.dispatch('phone-capture', { op: 'evaluate', fn: `() => {
        document.body.innerHTML = '<input style="height:60px;width:80%"><div style="position:fixed;bottom:0">BOTTOM</div>';
        document.body.style.cssText = 'margin:0;height:2000px;background:linear-gradient(red,blue)';
    }` });
    const frames: ScreencastFrame[] = [];
    const desktop = (frame: ScreencastFrame) => frames.push(frame);
    const phone = () => { };
    const detachDesktop = await service.attachViewer('phone-capture', desktop, () => { });
    const detachPhone = await service.attachViewer('phone-capture', phone, () => { });
    try {
        for (const [width, height] of [[402, 651], [402, 405], [402, 591], [402, 651], [390, 600], [1000, 700]]) {
            const result = await service.dispatchForViewer('phone-capture', phone, { op: 'claimViewport', width, height });
            expect(result.ok).toBe(true);
            await delay(250);
            frames.length = 0;
            for (let index = 0; index < 4; index++) {
                await service.dispatch('phone-capture', { op: 'evaluate', fn: `() => { document.body.style.opacity = '${index % 2 ? 1 : 0.99}'; }` });
                await delay(60);
            }
            const inner = await service.dispatch('phone-capture', { op: 'evaluate', fn: '() => [innerWidth, innerHeight, devicePixelRatio]' });
            expect(JSON.parse(inner.value!)).toEqual([width, height, 2]);
            expect(frames.length).toBeGreaterThan(0);
            for (const frame of frames) {
                expect({ width: frame.width, height: frame.height }).toEqual({ width, height });
                expect(jpegSize(frame.data)).toEqual({ width: width * 2, height: height * 2 });
            }
        }
    } finally { detachPhone(); detachDesktop(); }
});

it('never publishes mismatched frames across rapid keyboard resize and viewer replacement', async () => {
    await service.dispatch('racing-capture', { op: 'evaluate', fn: `() => {
        document.body.innerHTML = '<input style="height:60px;width:80%">';
        document.body.style.cssText = 'margin:0;height:2000px;background:linear-gradient(red,blue)';
    }` });
    const frames: ScreencastFrame[] = [];
    const observer = (frame: ScreencastFrame) => frames.push(frame);
    const detachObserver = await service.attachViewer('racing-capture', observer, () => { });
    let detachPhone = () => { };
    try {
        for (let cycle = 0; cycle < 4; cycle++) {
            const phone = () => { };
            detachPhone = await service.attachViewer('racing-capture', phone, () => { });
            await service.dispatchForViewer('racing-capture', phone, { op: 'claimViewport', width: 402, height: 651 });
            await Promise.all([405, 591, 651].map((height) => service.dispatchForViewer('racing-capture', phone, { op: 'resize', width: 402, height })));
            await delay(cycle % 2 ? 5 : 160);
            detachPhone();
        }
        await service.dispatchForViewer('racing-capture', observer, { op: 'claimViewport', width: 390, height: 679 });
        const deadline = Date.now() + 5_000;
        while (!frames.some((frame) => frame.width === 390 && frame.height === 679) && Date.now() < deadline) await delay(25);
        expect(frames.some((frame) => frame.width === 390 && frame.height === 679)).toBe(true);
        for (const frame of frames) expect(jpegSize(frame.data)).toEqual({ width: frame.width * 2, height: frame.height * 2 });
    } finally { detachPhone(); detachObserver(); }
});

it('continues painting typed text, clicks and scrolling after the initial phone frame', async () => {
    const setup = await service.dispatch('interactive-capture', { op: 'evaluate', fn: `() => {
        document.body.innerHTML = '<input style="height:60px;width:80%"><button style="height:60px">Click</button>';
        document.querySelector('button').onclick = function() { this.textContent = 'Clicked'; };
        document.body.style.cssText = 'margin:0;height:3000px;background:linear-gradient(red,blue)';
    }` });
    expect(setup.ok).toBe(true);
    const frames: ScreencastFrame[] = [];
    const hash = (frame: ScreencastFrame) => createHash('sha256').update(frame.data).digest('hex');
    const viewer = (frame: ScreencastFrame) => {
        frames.push(frame);
    };
    const detach = await service.attachViewer('interactive-capture', viewer, () => { });
    const until = async (predicate: () => boolean) => {
        const deadline = Date.now() + 5_000;
        while (!predicate() && Date.now() < deadline) await delay(25);
        expect(predicate()).toBe(true);
    };
    try {
        for (const height of [651, 405, 591, 651]) {
            await service.dispatchForViewer('interactive-capture', viewer, { op: 'claimViewport', width: 402, height });
            await until(() => frames.at(-1)?.height === height);
            await delay(200);
            const verifyPaint = async (action: () => Promise<unknown>) => {
                const before = frames.length;
                const beforeHash = hash(frames.at(-1)!);
                await action();
                await until(() => frames.slice(before).some((frame) => hash(frame) !== beforeHash));
            };
            await service.dispatch('interactive-capture', { op: 'evaluate', fn: '() => { scrollTo(0,0); document.querySelector("input").focus(); }' });
            await delay(150);
            await verifyPaint(() => service.dispatchInput('interactive-capture', { kind: 'key', type: 'char', text: `Typed ${height}` }, viewer));
            await verifyPaint(() => service.dispatch('interactive-capture', { op: 'evaluate', fn: `() => {
                const button=document.querySelector('button'); button.onclick = function() { this.textContent = 'Clicked ${height}'; }; button.click();
            }` }));
            await verifyPaint(() => service.dispatchInput('interactive-capture', { kind: 'mouse', type: 'mouseWheel', x: 200, y: 300, deltaY: 700 }, viewer));
        }
        for (const frame of frames) expect(jpegSize(frame.data)).toEqual({ width: frame.width * 2, height: frame.height * 2 });
    } finally { detach(); }
});

it('delivers changed phone frames over the real socket after input and toolbar actions', async () => {
    const streams = new BrowserStreamServer(service);
    let socket: WebSocket | null = null;
    try {
        await service.dispatch('socket-interactive', { op: 'evaluate', fn: `() => {
            document.body.innerHTML = '<input style="height:60px;width:80%">';
            document.body.style.cssText='margin:0;height:3000px;background:linear-gradient(red,blue)';
            document.querySelector('input').focus();
        }` });
        const { port, token } = await streams.mintToken('socket-interactive');
        socket = new WebSocket(`ws://127.0.0.1:${port}`, `sage-browser.${token}`);
        const hashes: string[] = [];
        const results: string[] = [];
        socket.on('message', (raw, binary) => {
            if (binary) hashes.push(createHash('sha256').update(raw.toString('base64')).digest('hex'));
            else { const message = JSON.parse(raw.toString()); if (message.type === 'result') results.push(message.id); }
        });
        await new Promise<void>((resolve) => socket!.once('open', resolve));
        const until = async (predicate: () => boolean) => {
            const deadline = Date.now() + 5_000;
            while (!predicate() && Date.now() < deadline) await delay(25);
            expect(predicate()).toBe(true);
        };
        socket.send(JSON.stringify({ type: 'op', id: 'fit', operation: { op: 'claimViewport', width: 402, height: 651 } }));
        await until(() => results.includes('fit') && hashes.length > 0);
        await delay(250);
        for (let index = 0; index < 4; index++) {
            const before = hashes.length;
            const last = hashes.at(-1);
            socket.send(JSON.stringify({ type: 'input', event: { kind: 'key', type: 'char', text: `Paint${index}` } }));
            await until(() => hashes.slice(before).some((hash) => hash !== last));
        }
    } finally { socket?.terminate(); await streams.shutdown(); }
});

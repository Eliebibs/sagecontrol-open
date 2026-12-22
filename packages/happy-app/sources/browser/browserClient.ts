import type { BrowserInputEvent, BrowserOp, BrowserOpResult, BrowserPageState, BrowserPasteContent } from '@slopus/happy-wire';

import { storage } from '@/sync/storage';
import { browserStreamTokenRPC } from '@/sync/ops';

const RECONNECT_MIN_MS = 500;
const RECONNECT_MAX_MS = 10_000;
const CONNECT_TIMEOUT_MS = 4000;
const READY_TIMEOUT_MS = 30_000;
const OP_TIMEOUT_MS = 45_000;
const HEALTH_INTERVAL_MS = 5000;
const HEALTH_TIMEOUT_MS = 15_000;

export type BrowserConnectionStatus = 'connecting' | 'connected' | 'error';
export interface BrowserFrame { jpeg: Uint8Array; width: number; height: number }
export interface BrowserClientHandlers {
    onFrame: (frame: BrowserFrame) => void;
    onState: (state: BrowserPageState) => void;
    onStatus: (status: BrowserConnectionStatus, detail?: string) => void;
}
interface PendingOp {
    resolve: (result: BrowserOpResult) => void;
    timer: ReturnType<typeof setTimeout>;
}

export function isRecoverableBrowserConnectionError(error: string | undefined): boolean {
    return !!error && /reconnect|not connected|offline|timed? out|timeout/i.test(error);
}

export function hostCandidates(machineId: string, reported?: string[]): string[] {
    const candidates = (reported ?? []).map((host) => host.trim()).filter(Boolean);
    const host = storage.getState().machines[machineId]?.metadata?.host?.trim();
    if (host) {
        const bare = host.replace(/-dev$/, '');
        candidates.push(bare, `${bare}.local`);
    }
    candidates.push('127.0.0.1');
    return [...new Set(candidates)];
}

export class BrowserPaneClient {
    private socket: WebSocket | null = null;
    private attempts = new Set<WebSocket>();
    private closed = true;
    private ready = false;
    private generation = 0;
    private reconnectDelay = RECONNECT_MIN_MS;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private healthTimer: ReturnType<typeof setInterval> | null = null;
    private readyTimer: ReturnType<typeof setTimeout> | null = null;
    private nextOpId = 1;
    private inputRevision = 0;
    private pendingOps = new Map<string, PendingOp>();
    private frameSink: ((frame: BrowserFrame) => void) | null = null;
    private paneSize: { width: number; height: number } | null = null;
    private preferredHost: string | null = null;

    constructor(
        private readonly machineId: string,
        private readonly tabId: string,
        private readonly handlers: BrowserClientHandlers,
    ) {}

    attachFrameSink(sink: ((frame: BrowserFrame) => void) | null): void { this.frameSink = sink; }

    start(): void {
        if (!this.closed) return;
        this.closed = false;
        void this.connect(++this.generation);
    }

    reconnect(): void { this.stop(); this.start(); }

    stop(): void {
        this.sendInput({ kind: 'reset' });
        this.closed = true;
        this.generation += 1;
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
        this.clearConnectionTimers();
        this.failPending('Browser disconnected. Try again once connected.');
        const socket = this.socket;
        this.socket = null;
        this.ready = false;
        this.handlers.onStatus('connecting');
        socket?.close();
        for (const attempt of this.attempts) attempt.close();
        this.attempts.clear();
        this.reconnectDelay = RECONNECT_MIN_MS;
    }

    get connected(): boolean { return this.ready && this.socket?.readyState === WebSocket.OPEN; }

    sendInput(event: BrowserInputEvent): void {
        if ((event.kind === 'mouse' && event.type === 'mousePressed')
            || (event.kind === 'key' && (event.type === 'char' || (event.type === 'keyDown' && !['Meta', 'Control', 'Alt', 'Shift'].includes(event.key ?? ''))))) this.inputRevision += 1;
        if (this.connected) this.socket!.send(JSON.stringify({ type: 'input', event }));
    }

    async paste(content: BrowserPasteContent | Promise<BrowserPasteContent>): Promise<BrowserOpResult> {
        const generation = this.generation;
        const revision = this.inputRevision;
        try {
            const ready = await content;
            if (generation !== this.generation || revision !== this.inputRevision) {
                return { ok: false, error: 'The selected field changed while reading the clipboard. Select it and paste again.' };
            }
            return this.sendOp({ op: 'paste', content: ready });
        } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : 'Could not read the clipboard.' };
        }
    }

    setPaneSize(width: number, height: number, push = true): void {
        const size = { width: Math.round(width), height: Math.round(height) };
        if (size.width < 50 || size.height < 50) return;
        if (this.paneSize?.width === size.width && this.paneSize?.height === size.height) return;
        this.paneSize = size;
        if (push && this.connected) void this.sendOp({ op: 'resize', ...size });
    }

    fitToPane(): Promise<BrowserOpResult> {
        return this.paneSize
            ? this.sendOp({ op: 'claimViewport', ...this.paneSize })
            : Promise.resolve({ ok: false, error: 'Browser view is not visible yet.' });
    }

    sendOp(operation: BrowserOp): Promise<BrowserOpResult> {
        if (!['status', 'resize', 'claimViewport', 'snapshot', 'screenshot'].includes(operation.op)) this.inputRevision += 1;
        if (!this.connected) return Promise.resolve({ ok: false, error: 'Browser is reconnecting. Try again once connected.' });
        const id = `op-${this.nextOpId++}`;
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                this.pendingOps.delete(id);
                resolve({ ok: false, error: 'Browser took too long to respond. Try again.' });
            }, OP_TIMEOUT_MS);
            this.pendingOps.set(id, { resolve, timer });
            try { this.socket!.send(JSON.stringify({ type: 'op', operation, id })); }
            catch { this.resolveOp(id, { ok: false, error: 'Browser disconnected.' }); }
        });
    }

    private resolveOp(id: string, result: BrowserOpResult): void {
        const pending = this.pendingOps.get(id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pendingOps.delete(id);
        pending.resolve(result);
    }

    private failPending(error: string): void {
        for (const id of this.pendingOps.keys()) this.resolveOp(id, { ok: false, error });
    }

    private clearConnectionTimers(): void {
        if (this.healthTimer) clearInterval(this.healthTimer);
        if (this.readyTimer) clearTimeout(this.readyTimer);
        this.healthTimer = null;
        this.readyTimer = null;
    }

    private scheduleReconnect(generation: number): void {
        if (this.closed || generation !== this.generation || this.reconnectTimer) return;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            void this.connect(generation);
        }, this.reconnectDelay);
        this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
    }

    private async connect(generation: number): Promise<void> {
        const stale = () => this.closed || generation !== this.generation;
        if (stale()) return;
        this.handlers.onStatus('connecting');
        try {
            let minted = await browserStreamTokenRPC(this.machineId, this.tabId);
            if (stale()) return;
            if (!minted.ok || !minted.port || !minted.token) throw new Error(minted.error ?? 'Browser host is unavailable.');
            const hosts = hostCandidates(this.machineId, minted.hosts);
            if (this.preferredHost && hosts.includes(this.preferredHost)) {
                hosts.splice(hosts.indexOf(this.preferredHost), 1);
                hosts.unshift(this.preferredHost);
            }
            for (let i = 0; i < hosts.length; i++) {
                if (i > 0) minted = await browserStreamTokenRPC(this.machineId, this.tabId);
                if (stale()) return;
                if (!minted.ok || !minted.port || !minted.token) break;
                if (await this.tryHost(hosts[i], minted.port, minted.token, generation)) return;
                if (stale()) return;
            }
            this.handlers.onStatus('error', 'Cannot reach the browser host. Check that it is awake and both devices are connected to Tailscale.');
        } catch (error) {
            if (stale()) return;
            const detail = error instanceof Error ? error.message : 'Browser host is unavailable.';
            this.handlers.onStatus(isRecoverableBrowserConnectionError(detail) ? 'connecting' : 'error', detail);
        }
        this.scheduleReconnect(generation);
    }

    private tryHost(host: string, port: number, token: string, generation: number): Promise<boolean> {
        return new Promise((resolve) => {
            let socket: WebSocket;
            try {
                const authority = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
                socket = new WebSocket(`ws://${authority}:${port}/`, `sage-browser.${token}`);
            } catch { resolve(false); return; }
            this.attempts.add(socket);
            socket.binaryType = 'arraybuffer';
            let settled = false;
            const finish = (opened: boolean) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                this.attempts.delete(socket);
                if (!opened) socket.close();
                resolve(opened);
            };
            const timer = setTimeout(() => finish(false), host === '127.0.0.1' ? 650 : CONNECT_TIMEOUT_MS);
            socket.onopen = () => {
                if (settled || this.closed || generation !== this.generation) { finish(false); socket.close(); return; }
                finish(true);
                this.preferredHost = host;
                this.adopt(socket);
            };
            socket.onerror = () => finish(false);
            socket.onclose = () => finish(false);
        });
    }

    private adopt(socket: WebSocket): void {
        this.socket = socket;
        this.ready = false;
        let lastMessageAt = Date.now();
        let supportsHeartbeat = false;
        const becomeReady = () => {
            if (this.ready) return;
            this.ready = true;
            this.reconnectDelay = RECONNECT_MIN_MS;
            if (this.readyTimer) clearTimeout(this.readyTimer);
            this.readyTimer = null;
            this.handlers.onStatus('connected');
            if (this.paneSize) void this.sendOp({ op: 'resize', ...this.paneSize });
        };
        this.readyTimer = setTimeout(() => {
            if (this.socket === socket) this.reconnect();
        }, READY_TIMEOUT_MS);
        this.healthTimer = setInterval(() => {
            if (socket.readyState !== WebSocket.OPEN) return;
            if (supportsHeartbeat && Date.now() - lastMessageAt > HEALTH_TIMEOUT_MS) {
                this.reconnect();
                return;
            }
            socket.send(JSON.stringify({ type: 'ping' }));
        }, HEALTH_INTERVAL_MS);
        socket.onmessage = (event: MessageEvent) => {
            if (this.socket !== socket) return;
            lastMessageAt = Date.now();
            if (event.data instanceof ArrayBuffer) {
                if (event.data.byteLength <= 8) return;
                const view = new DataView(event.data);
                const width = view.getUint32(0, true), height = view.getUint32(4, true);
                if (!width || !height) return;
                becomeReady();
                (this.frameSink ?? this.handlers.onFrame)({ width, height, jpeg: new Uint8Array(event.data, 8) });
                return;
            }
            try {
                const msg = JSON.parse(String(event.data));
                if (msg.type === 'pong') supportsHeartbeat = true;
                if (msg.type === 'state') { becomeReady(); this.handlers.onState(msg.state); }
                if (msg.type === 'result') this.resolveOp(msg.id, msg.result);
            } catch {  }
        };
        socket.onclose = () => {
            if (this.socket !== socket) return;
            this.socket = null;
            this.ready = false;
            this.clearConnectionTimers();
            this.failPending('Browser disconnected. Try again once connected.');
            if (!this.closed) {
                this.handlers.onStatus('connecting');
                this.scheduleReconnect(this.generation);
            }
        };
        socket.onerror = () => socket.close();
    }
}

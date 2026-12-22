import { createServer, type Server } from 'node:http';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { WebSocketServer, WebSocket } from 'ws';
import {
    BrowserOpSchema,
    BrowserInputEventSchema,
    BROWSER_STREAM_TOKEN_TTL_MS,
    BROWSER_SCREENCAST_MAX_FPS,
    BROWSER_STREAM_MAX_MESSAGE_BYTES,
    type BrowserPageState,
} from '@slopus/happy-wire';
import { logger } from '@/ui/logger';
import type { BrowserService, ScreencastFrame } from './service';

const MIN_FRAME_INTERVAL_MS = Math.floor(1000 / BROWSER_SCREENCAST_MAX_FPS);

const MAX_BUFFERED_BYTES = 0;
const MAX_PENDING_MESSAGES = 128;
const MAX_MESSAGE_BYTES = BROWSER_STREAM_MAX_MESSAGE_BYTES;
const MAX_PENDING_BYTES = MAX_MESSAGE_BYTES;
const HEARTBEAT_INTERVAL_MS = 15_000;

interface PendingToken {
    tabId: string;
    expiresAt: number;
}

export function isAllowedPeer(remoteAddress: string | undefined): boolean {
    if (!remoteAddress) return false;
    const address = remoteAddress.replace(/^::ffff:/, '').toLowerCase();
    if (address === '127.0.0.1' || address === '::1' || address.startsWith('127.')) return true;
    if (address.startsWith('fd7a:115c:a1e0')) return true;
    const v4 = address.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
    if (v4) {
        const first = Number(v4[1]);
        const second = Number(v4[2]);
        if (first === 100 && second >= 64 && second <= 127) return true;
    }
    return false;
}

export function reachableHosts(): string[] {
    const tailnet: string[] = [];
    for (const addresses of Object.values(networkInterfaces())) {
        for (const entry of addresses ?? []) {
            if (entry.internal) continue;
            if (entry.family !== 'IPv4') continue;
            if (isAllowedPeer(entry.address)) tailnet.push(entry.address);
        }
    }
    return [...new Set([...tailnet, '127.0.0.1'])];
}

export class BrowserStreamServer {
    private httpServer: Server | null = null;
    private wss: WebSocketServer | null = null;
    private port = 0;
    private tokens = new Map<string, PendingToken>();
    private starting: Promise<number> | null = null;

    constructor(private readonly service: BrowserService) { }

    private async ensureListening(): Promise<number> {
        if (this.httpServer && this.port) return this.port;
        if (this.starting) return this.starting;
        const starting = this.startListening();
        this.starting = starting;
        try { return await starting; }
        finally { if (this.starting === starting) this.starting = null; }
    }

    private async startListening(): Promise<number> {
        const httpServer = createServer((_req, res) => {
            res.writeHead(404).end();
        });
        const wss = new WebSocketServer({
            server: httpServer,
            maxPayload: MAX_MESSAGE_BYTES,
            handleProtocols: (protocols) => {
                for (const protocol of protocols) {
                    if (protocol.startsWith('sage-browser.')) return protocol;
                }
                return false;
            },
        });

        wss.on('connection', (socket, request) => {
            if (!isAllowedPeer(request.socket.remoteAddress ?? undefined)) {
                logger.debug(`[BROWSER STREAM] refusing peer ${request.socket.remoteAddress}`);
                socket.close(4403, 'forbidden');
                return;
            }
            const offered = (request.headers['sec-websocket-protocol'] ?? '')
                .toString()
                .split(',')
                .map((value) => value.trim());
            const token = offered
                .find((value) => value.startsWith('sage-browser.'))
                ?.slice('sage-browser.'.length) ?? '';
            const claim = this.tokens.get(token);
            this.tokens.delete(token);
            if (!claim || claim.expiresAt < Date.now()) {
                socket.close(4401, 'invalid or expired token');
                return;
            }
            void this.handleViewer(socket, claim.tabId);
        });

        await new Promise<void>((resolve, reject) => {
            httpServer.once('error', reject);
            httpServer.listen(0, '0.0.0.0', () => resolve());
        });
        const address = httpServer.address();
        this.port = typeof address === 'object' && address ? address.port : 0;
        this.httpServer = httpServer;
        this.wss = wss;
        logger.debug(`[BROWSER STREAM] listening on ${this.port}`);
        return this.port;
    }

    async mintToken(tabId: string): Promise<{ port: number; token: string; hosts: string[] }> {
        const port = await this.ensureListening();
        const hosts = reachableHosts();
        const token = randomBytes(24).toString('base64url');
        this.tokens.set(token, { tabId, expiresAt: Date.now() + BROWSER_STREAM_TOKEN_TTL_MS });
        for (const [key, value] of this.tokens) {
            if (value.expiresAt < Date.now()) this.tokens.delete(key);
        }
        return { port, token, hosts };
    }

    private async handleViewer(socket: WebSocket, tabId: string): Promise<void> {
        let lastFrameSentAt = 0;
        let latestFrame: ScreencastFrame | null = null;
        let flushTimer: NodeJS.Timeout | null = null;
        let detach: (() => void) | null = null;
        let attached = false;
        let closed = false;
        let alive = true;
        const pending: unknown[] = [];
        let pendingBytes = 0;
        let activePasteBytes = 0;
        const heartbeat = setInterval(() => {
            if (!alive) { socket.terminate(); return; }
            alive = false;
            if (socket.readyState === WebSocket.OPEN) socket.ping();
        }, HEARTBEAT_INTERVAL_MS);
        heartbeat.unref?.();
        socket.on('pong', () => { alive = true; });
        const cleanup = () => {
            if (closed) return;
            closed = true;
            clearInterval(heartbeat);
            if (flushTimer) clearTimeout(flushTimer);
            flushTimer = null;
            latestFrame = null;
            pending.length = 0;
            detach?.();
            detach = null;
        };
        socket.on('close', cleanup);
        socket.on('error', () => { cleanup(); socket.close(); });

        const flush = () => {
            flushTimer = null;
            const frame = latestFrame;
            if (!frame || socket.readyState !== WebSocket.OPEN) return;
            if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
                flushTimer = setTimeout(flush, MIN_FRAME_INTERVAL_MS);
                return;
            }
            latestFrame = null;
            lastFrameSentAt = Date.now();
            const header = Buffer.allocUnsafe(8);
            header.writeUInt32LE(frame.width, 0);
            header.writeUInt32LE(frame.height, 4);
            socket.send(Buffer.concat([header, frame.data]), { binary: true });
        };

        const onFrame = (frame: ScreencastFrame) => {
            if (closed) return;
            latestFrame = frame;
            if (flushTimer) return;
            const wait = Math.max(0, lastFrameSentAt + MIN_FRAME_INTERVAL_MS - Date.now());
            if (wait === 0) flush();
            else flushTimer = setTimeout(flush, wait);
        };

        const onState = (state: BrowserPageState) => {
            if (socket.readyState !== WebSocket.OPEN) return;
            socket.send(JSON.stringify({ type: 'state', state }));
        };

        const handleMessage = (parsed: unknown) => {
            if (closed || !parsed || typeof parsed !== 'object') return;
            const msg = parsed as { type?: string; event?: unknown; operation?: unknown; id?: string };
            if (msg.type === 'input') {
                const event = BrowserInputEventSchema.safeParse(msg.event);
                if (event.success) void this.service.dispatchInput(tabId, event.data, onFrame);
            } else if (msg.type === 'op') {
                const op = BrowserOpSchema.safeParse(msg.operation);
                if (!op.success) {
                    if (msg.id) socket.send(JSON.stringify({ type: 'result', id: msg.id, result: { ok: false, error: 'invalid operation' } }));
                    return;
                }
                const pasteBytes = op.data.op === 'paste' ? (op.data.content.kind === 'image' ? op.data.content.base64.length : op.data.content.text.length * 4) : 0;
                if (activePasteBytes + pasteBytes > MAX_MESSAGE_BYTES) {
                    if (msg.id) socket.send(JSON.stringify({ type: 'result', id: msg.id, result: { ok: false, error: 'An image is still pasting. Wait for it to finish, then try again.' } }));
                    return;
                }
                activePasteBytes += pasteBytes;
                void this.service.dispatchForViewer(tabId, onFrame, op.data).then((result) => {
                    if (msg.id && socket.readyState === WebSocket.OPEN) {
                        const { screenshotBase64: _drop, ...slim } = result;
                        socket.send(JSON.stringify({ type: 'result', id: msg.id, result: slim }));
                    }
                }).finally(() => { activePasteBytes -= pasteBytes; });
            }
        };
        socket.on('message', (raw, isBinary) => {
            if (isBinary || closed) return;
            let parsed: unknown;
            try { parsed = JSON.parse(raw.toString()); } catch { return; }
            if (parsed && typeof parsed === 'object' && 'type' in parsed && parsed.type === 'ping') {
                alive = true;
                if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'pong' }));
                return;
            }
            if (attached) { handleMessage(parsed); return; }
            pendingBytes += Array.isArray(raw) ? raw.reduce((bytes, part) => bytes + part.byteLength, 0) : raw.byteLength;
            if (pending.length >= MAX_PENDING_MESSAGES || pendingBytes > MAX_PENDING_BYTES) { socket.close(4400, 'too many pending inputs'); return; }
            pending.push(parsed);
        });

        try {
            const release = await this.service.attachViewer(tabId, onFrame, onState);
            if (closed || socket.readyState !== WebSocket.OPEN) { release(); cleanup(); return; }
            detach = release;
            attached = true;
            for (const message of pending.splice(0)) handleMessage(message);
        } catch (error) {
            cleanup();
            socket.close(4500, error instanceof Error ? error.message.slice(0, 120) : 'attach failed');
        }
    }

    async shutdown(): Promise<void> {
        this.tokens.clear();
        if (this.wss) {
            for (const client of this.wss.clients) client.close(1001, 'daemon shutting down');
            this.wss.close();
            this.wss = null;
        }
        if (this.httpServer) {
            await new Promise<void>((resolve) => this.httpServer!.close(() => resolve()));
            this.httpServer = null;
        }
        this.port = 0;
    }
}

#!/usr/bin/env node
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { FeedbackStore, STATUSES } from './store.js';

const MAX_BODY = 24 * 1024 * 1024;

function defaultDataDir() {
    return process.env.FEEDBACK_DATA_DIR || path.join(os.homedir(), '.sagecontrol', 'feedback');
}

function send(res, status, body, headers = {}) {
    const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, {
        'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        ...headers,
    });
    res.end(payload);
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on('data', (c) => {
            size += c.length;
            if (size > MAX_BODY) {
                reject(Object.assign(new Error('payload_too_large'), { statusCode: 413 }));
                req.destroy();
                return;
            }
            chunks.push(c);
        });
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', reject);
    });
}

export function createServer(store, { version = '0.1.0' } = {}) {
    return http.createServer(async (req, res) => {
        try {
            const url = new URL(req.url, 'http://localhost');
            const parts = url.pathname.split('/').filter(Boolean);

            if (req.method === 'OPTIONS') return send(res, 204, '');

            if (req.method === 'GET' && url.pathname === '/health') {
                return send(res, 200, { ok: true, service: 'feedback-server', version, count: store.count() });
            }

            const requiredToken = process.env.FEEDBACK_TOKEN || null;
            if (requiredToken && req.headers['x-feedback-token'] !== requiredToken) {
                return send(res, 401, { error: 'missing or bad x-feedback-token' });
            }

            if (req.method === 'POST' && url.pathname === '/feedback') {
                const raw = await readBody(req);
                let parsed;
                try {
                    parsed = JSON.parse(raw.toString('utf8') || '{}');
                } catch {
                    return send(res, 400, { error: 'invalid_json' });
                }
                const entry = store.create({
                    notes: parsed.notes,
                    screenshot: parsed.screenshot,
                    state: parsed.state,
                    createdAt: parsed.createdAt,
                });
                return send(res, 201, entry);
            }

            if (req.method === 'GET' && url.pathname === '/feedback') {
                const limit = url.searchParams.get('limit');
                const since = url.searchParams.get('since');
                return send(res, 200, {
                    items: store.list({
                        limit: limit ? Number(limit) : undefined,
                        since: since ? Number(since) : null,
                    }),
                });
            }

            if (parts[0] === 'feedback' && parts[1]) {
                const id = decodeURIComponent(parts[1]);

                if (req.method === 'GET' && parts[2] === 'screenshot') {
                    const p = store.screenshotPath(id);
                    if (!p) return send(res, 404, { error: 'no_screenshot' });
                    return send(res, 200, fs.readFileSync(p), { 'Content-Type': 'image/png' });
                }

                if (req.method === 'GET' && !parts[2]) {
                    const entry = store.get(id, { includeScreenshot: true });
                    if (!entry) return send(res, 404, { error: 'not_found' });
                    return send(res, 200, entry);
                }

                if (req.method === 'PATCH' && !parts[2]) {
                    const raw = await readBody(req);
                    let parsed;
                    try {
                        parsed = JSON.parse(raw.toString('utf8') || '{}');
                    } catch {
                        return send(res, 400, { error: 'invalid_json' });
                    }
                    const result = store.setStatus(id, parsed.status);
                    if (result && result.error === 'invalid_status') {
                        return send(res, 400, { error: 'invalid_status', allowed: STATUSES });
                    }
                    if (!result) return send(res, 404, { error: 'not_found' });
                    return send(res, 200, result);
                }
            }

            return send(res, 404, { error: 'not_found' });
        } catch (err) {
            const status = err && err.statusCode ? err.statusCode : 500;
            return send(res, status, { error: err && err.message ? err.message : 'internal_error' });
        }
    });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname;
if (isMain) {
    const dataDir = defaultDataDir();
    const store = new FeedbackStore(dataDir);
    const port = Number(process.env.FEEDBACK_PORT) || 4477;
    const host = process.env.FEEDBACK_HOST || '127.0.0.1';
    const server = createServer(store);
    server.listen(port, host, () => {
        // eslint-disable-next-line no-console
        console.log(`[feedback-server] listening on http://${host}:${port}  data=${dataDir}`);
    });
    const shutdown = () => {
        server.close();
        store.close();
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

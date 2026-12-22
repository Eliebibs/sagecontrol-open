import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FeedbackStore } from './store.js';
import { createServer } from './server.js';

const PNG_B64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNk+M9QDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function listen(server) {
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

function req(port, method, urlPath, body) {
    return new Promise((resolve, reject) => {
        const data = body === undefined ? undefined : JSON.stringify(body);
        const r = http.request(
            { host: '127.0.0.1', port, method, path: urlPath, headers: { 'Content-Type': 'application/json' } },
            (res) => {
                const chunks = [];
                res.on('data', (c) => chunks.push(c));
                res.on('end', () => {
                    const raw = Buffer.concat(chunks);
                    const ct = res.headers['content-type'] || '';
                    resolve({
                        status: res.statusCode,
                        body: ct.includes('json') ? JSON.parse(raw.toString() || '{}') : raw,
                    });
                });
            },
        );
        r.on('error', reject);
        if (data) r.write(data);
        r.end();
    });
}

test('feedback service: round-trip, status patch, persistence across restart', async (t) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-test-'));
    t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

    let store = new FeedbackStore(dataDir);
    let server = createServer(store);
    let port = await listen(server);

    const health = await req(port, 'GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.count, 0);

    const state = {
        workspace: { tabs: [{ tab: 1, name: 'acme', panes: [{ pane: 1, name: 'agent A' }] }] },
        focusedSessionId: 'sess-123',
        route: '/session/sess-123',
        viewport: { width: 1680, height: 1000 },
    };
    const post = await req(port, 'POST', '/feedback', {
        notes: 'the loop badge overlaps the tab name',
        screenshot: `data:image/png;base64,${PNG_B64}`,
        state,
    });
    assert.equal(post.status, 201);
    assert.ok(post.body.id.startsWith('fb_'));
    assert.equal(post.body.status, 'new');
    assert.equal(post.body.hasScreenshot, true);
    const id = post.body.id;

    const onDisk = path.join(dataDir, 'screenshots', `${id}.png`);
    assert.ok(fs.existsSync(onDisk), 'screenshot png persisted to disk');
    assert.deepEqual(fs.readFileSync(onDisk), Buffer.from(PNG_B64, 'base64'));

    const list = await req(port, 'GET', '/feedback');
    assert.equal(list.status, 200);
    assert.equal(list.body.items.length, 1);
    assert.equal(list.body.items[0].id, id);
    assert.equal(list.body.items[0].screenshot, undefined, 'list omits screenshot bytes');
    assert.equal(list.body.items[0].state.focusedSessionId, 'sess-123');

    const full = await req(port, 'GET', `/feedback/${id}`);
    assert.equal(full.status, 200);
    assert.ok(full.body.screenshot.startsWith('data:image/png;base64,'));
    assert.equal(full.body.screenshot.split(',')[1], PNG_B64);
    assert.equal(full.body.state.workspace.tabs[0].name, 'acme');

    const rawPng = await req(port, 'GET', `/feedback/${id}/screenshot`);
    assert.equal(rawPng.status, 200);
    assert.ok(Buffer.isBuffer(rawPng.body) && rawPng.body.length > 60);

    const patch = await req(port, 'PATCH', `/feedback/${id}`, { status: 'acknowledged' });
    assert.equal(patch.status, 200);
    assert.equal(patch.body.status, 'acknowledged');
    const badPatch = await req(port, 'PATCH', `/feedback/${id}`, { status: 'bogus' });
    assert.equal(badPatch.status, 400);

    const sinceNow = await req(port, 'GET', `/feedback?since=${Date.now()}`);
    assert.equal(sinceNow.body.items.length, 0);

    assert.equal((await req(port, 'GET', '/feedback/nope')).status, 404);

    await new Promise((r) => server.close(r));
    store.close();

    store = new FeedbackStore(dataDir);
    server = createServer(store);
    port = await listen(server);
    const afterRestart = await req(port, 'GET', `/feedback/${id}`);
    assert.equal(afterRestart.status, 200);
    assert.equal(afterRestart.body.status, 'acknowledged', 'status survived restart');
    assert.equal(afterRestart.body.screenshot.split(',')[1], PNG_B64, 'screenshot survived restart');
    const healthAfter = await req(port, 'GET', '/health');
    assert.equal(healthAfter.body.count, 1);

    await new Promise((r) => server.close(r));
    store.close();
});

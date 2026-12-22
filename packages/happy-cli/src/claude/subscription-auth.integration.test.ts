import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';
import { createSubscriptionEnvironment, SUBSCRIPTION_PROXY_TOKEN } from './subscription-auth';
import { createSubscriptionSettings } from './subscription-settings';

function sendMessage(response: ServerResponse) {
    const message = { id: 'msg_subscription_fixture', type: 'message', role: 'assistant', model: 'claude-haiku-4-5-20251001',
        content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } };
    const events = [
        { type: 'message_start', message },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'SUBSCRIPTION_OK' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } },
        { type: 'message_stop' },
    ];
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const event of events) response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    response.end();
}

describe('native Claude subscription transport', () => {
    it.each([
        { status: 200, error: '' },
        { status: 403, error: 'No Claude subscription is available. Run /login in Sage Control. API billing is disabled.' },
    ])('uses only subscriptions without local login (response $status)', async ({ status, error }) => {
        const root = await mkdtemp(join(tmpdir(), 'sage-subscription-sdk-'));
        const requests: { path: string; authorization: string | undefined; apiKey: string | string[] | undefined }[] = [];
        const unexpectedRequests: string[] = [];
        const server = createServer((request: IncomingMessage, response: ServerResponse) => {
            const path = new URL(request.url!, 'http://localhost').pathname;
            requests.push({ path, authorization: request.headers.authorization, apiKey: request.headers['x-api-key'] });
            request.resume();
            if (path === '/subscription/v1/messages') {
                if (status === 200) return sendMessage(response);
                response.writeHead(status, { 'content-type': 'application/json' });
                response.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: error } }));
                return;
            }
            if (path === '/subscription/v1/messages/count_tokens') {
                response.writeHead(200, { 'content-type': 'application/json' });
                response.end('{"input_tokens":1}');
                return;
            }
            if (path !== '/subscription/api/hello') unexpectedRequests.push(path);
            response.writeHead(404, { 'content-type': 'application/json' });
            response.end('{"type":"error","error":{"type":"not_found_error","message":"Subscription route only"}}');
        });
        try {
            await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
            const address = server.address();
            if (!address || typeof address === 'string') throw new Error('Fixture failed to bind');
            const configDir = join(root, '.claude');
            await mkdir(configDir);
            await writeFile(join(configDir, 'settings.json'), JSON.stringify({
                apiKeyHelper: 'false', env: {
                    ANTHROPIC_API_KEY: 'settings-paid-key', ANTHROPIC_BASE_URL: `http://127.0.0.1:${address.port}/unsafe`,
                    CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_USE_VERTEX: '1', CLAUDE_CODE_USE_FOUNDRY: '1',
                },
            }));
            const env = createSubscriptionEnvironment({
                ...process.env, HOME: root, CLAUDE_CONFIG_DIR: configDir,
                SAGECONTROL_AGENT_LB_URL: `http://127.0.0.1:${address.port}`,
                ANTHROPIC_API_KEY: 'inherited-paid-key', CLAUDE_CODE_OAUTH_TOKEN: 'expired-oauth-token',
                CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_TELEMETRY: '1',
                DISABLE_ERROR_REPORTING: '1', DISABLE_AUTOUPDATER: '1',
            });
            const abortController = new AbortController();
            const timer = setTimeout(() => abortController.abort(), 30_000);
            const results: string[] = [];
            const failures: string[] = [];
            try {
                for await (const message of query({ prompt: 'Reply SUBSCRIPTION_OK. Do not use tools.', options: {
                    cwd: root, env, settings: createSubscriptionSettings(undefined, env),
                    tools: [], mcpServers: {}, strictMcpConfig: true, maxTurns: 1,
                    model: 'claude-haiku-4-5', persistSession: false, abortController,
                } })) {
                    if (message.type === 'result') {
                        if (message.subtype === 'success') results.push(message.result);
                        else failures.push(...message.errors);
                    }
                }
            } catch (error) {
                if (status === 200) throw error;
                failures.push(error instanceof Error ? error.message : String(error));
            } finally { clearTimeout(timer); }
            if (status === 200) {
                expect(results).toEqual(['SUBSCRIPTION_OK']);
                expect(failures).toEqual([]);
            } else {
                expect([...results, ...failures].join('\n')).toContain(error);
            }
            expect(requests.length).toBeGreaterThan(0);
            expect(unexpectedRequests).toEqual([]);
            for (const request of requests.filter((request) => request.path.startsWith('/subscription/v1/'))) {
                expect(request.authorization).toBe(`Bearer ${SUBSCRIPTION_PROXY_TOKEN}`);
                expect(request.apiKey).toBeUndefined();
            }
        } finally {
            server.closeAllConnections();
            await new Promise<void>((resolve) => server.close(() => resolve()));
            await rm(root, { recursive: true, force: true });
        }
    }, 45_000);
});

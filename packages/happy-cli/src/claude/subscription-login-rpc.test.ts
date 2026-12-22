import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RpcHandlerManager } from '@/api/rpc/RpcHandlerManager';
import { decodeBase64, decrypt, encodeBase64, encrypt } from '@/api/encryption';
import { registerSubscriptionLoginHandler } from './subscription-login';

afterEach(() => vi.unstubAllEnvs());

describe('subscription login encrypted host RPC', () => {
    it('carries manual login through encrypted RPC and real loopback HTTP without returning/logging secrets', async () => {
        let completed = false;
        const state = 'unique-state';
        const code = 'private-one-time-code';
        const requests: { path: string; data: unknown }[] = [];
        const server = createServer(async (req, res) => {
            const parts: Buffer[] = [];
            for await (const part of req) parts.push(Buffer.from(part));
            const data = parts.length ? JSON.parse(Buffer.concat(parts).toString()) : null;
            requests.push({ path: req.url!, data });
            res.setHeader('Content-Type', 'application/json');
            if (req.url === '/subscription/policy') res.end(JSON.stringify({
                provider: 'anthropic', authentication: 'subscription-oauth', apiKeyFallback: false, extraUsage: false,
            }));
            else if (req.url === '/api/oauth/start') res.end(JSON.stringify({
                flowId: 'flow-test', authorizationUrl: `https://claude.com/cai/oauth/authorize?scope=user:inference&state=${state}&code_challenge_method=S256`,
            }));
            else if (req.url === '/api/oauth/manual-callback') {
                completed = data.flowId === 'flow-test' && data.callbackUrl === `${code}#${state}`;
                res.end(JSON.stringify({ status: completed ? 'success' : 'error' }));
            } else if (req.url === '/api/oauth/status?flowId=flow-test') res.end(JSON.stringify({
                status: completed ? 'success' : 'pending', accountId: completed ? 'subscription-a' : null,
                accessToken: 'never-return-this', refreshToken: 'never-return-refresh',
            }));
            else { res.statusCode = 404; res.end('{}'); }
        });
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
        vi.stubEnv('SAGECONTROL_AGENT_LB_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
        vi.stubEnv('HTTPS_PROXY', 'http://127.0.0.1:1');
        vi.stubEnv('HTTP_PROXY', 'http://127.0.0.1:1');
        const key = randomBytes(32);
        const logger = vi.fn();
        const manager = new RpcHandlerManager({ scopePrefix: 'isolated-chat', encryptionKey: key, encryptionVariant: 'legacy', logger });
        registerSubscriptionLoginHandler(manager);
        const call = async (params: unknown) => {
            const result = await manager.handleRequest({ method: 'isolated-chat:claude-subscription-login',
                params: encodeBase64(encrypt(key, 'legacy', params)) });
            return decrypt(key, 'legacy', decodeBase64(result));
        };
        try {
            expect(await call({ action: 'start' })).toMatchObject({ ok: true, flowId: 'flow-test' });
            expect(await call({ action: 'status', flowId: 'flow-test' })).toMatchObject({ status: 'pending' });
            const result = await call({ action: 'complete', flowId: 'flow-test', callback: `${code}#${state}` });
            expect(result).toEqual({ ok: true, status: 'success', flowId: 'flow-test', accountId: 'subscription-a' });
            expect(requests.find(request => request.path === '/api/oauth/start')?.data).toEqual({ provider: 'anthropic', subscriptionOnly: true });
            expect(JSON.stringify([logger.mock.calls, result])).not.toMatch(/private-one-time-code|never-return/);
        } finally {
            server.closeAllConnections();
            await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        }
    });
});

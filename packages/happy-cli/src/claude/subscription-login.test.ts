import { describe, expect, it, vi } from 'vitest';
import { createSubscriptionLoginHandler } from './subscription-login';

const policy = { provider: 'anthropic', authentication: 'subscription-oauth', apiKeyFallback: false, extraUsage: false };
const link = 'https://claude.com/cai/oauth/authorize?scope=user%3Ainference+user%3Aprofile&state=state-a&code_challenge_method=S256';

function fixture() {
    let timestamp = 0;
    let loginStatus = 'pending';
    const transport = vi.fn(async (path: string, _body?: unknown): Promise<unknown> => {
        if (path === '/subscription/policy') return policy;
        if (path === '/api/oauth/start') return { flowId: 'flow-a', authorizationUrl: link };
        if (path === '/api/oauth/cancel') { loginStatus = 'cancelled'; return { status: 'cancelled' }; }
        if (path === '/api/oauth/manual-callback') { loginStatus = 'success'; return { status: 'success' }; }
        if (path === '/api/oauth/status?flowId=flow-a') return { status: loginStatus, accountId: 'account-a', accessToken: 'must-not-leak' };
        throw new Error('Unexpected route');
    });
    return { transport, handler: createSubscriptionLoginHandler(transport, () => timestamp), advance: (ms: number) => { timestamp += ms; } };
}

describe('Claude subscription login RPC', () => {
    it('stores only a session-owned flow, requests subscription consent, and returns no tokens', async () => {
        const { handler, transport } = fixture();
        expect(await handler({ action: 'start' })).toEqual({ ok: true, flowId: 'flow-a', url: link, status: 'pending' });
        expect(transport).toHaveBeenCalledWith('/api/oauth/start', { provider: 'anthropic', subscriptionOnly: true });
        expect(await handler({ action: 'complete', flowId: 'flow-a', callback: 'secret-code#state-a' }))
            .toEqual({ ok: true, flowId: 'flow-a', status: 'success', accountId: 'account-a' });
        expect(transport).toHaveBeenCalledWith('/api/oauth/manual-callback', { flowId: 'flow-a', callbackUrl: 'secret-code#state-a' });
        expect(transport.mock.calls.filter(([path]) => path === '/subscription/policy')).toHaveLength(2);
    });

    it('never trusts an API-capable consent link or a router allowing extra usage', async () => {
        const a = fixture();
        a.transport.mockImplementation(async path => path === '/subscription/policy' ? policy
            : { flowId: 'flow-a', authorizationUrl: link.replace('user%3Ainference', 'org%3Acreate_api_key+user%3Ainference') });
        expect((await a.handler({ action: 'start' })).ok).toBe(false);
        const b = fixture();
        b.transport.mockResolvedValue({ ...policy, extraUsage: true });
        expect((await b.handler({ action: 'start' })).ok).toBe(false);
        expect(b.transport).toHaveBeenCalledTimes(1);
    });

    it('rejects wrong state and cross-session completion without exchanging any code', async () => {
        const { handler, transport } = fixture();
        await handler({ action: 'start' });
        const wrong = await handler({ action: 'complete', flowId: 'flow-a', callback: 'private-value#wrong-state' });
        expect(wrong.ok).toBe(false);
        expect(JSON.stringify(wrong)).not.toContain('private-value');
        expect((await handler({ action: 'complete', flowId: 'some-other-flow', callback: 'secret#state-a' })).ok).toBe(false);
        expect(transport.mock.calls.some(([path]) => path === '/api/oauth/manual-callback')).toBe(false);
        const otherSession = createSubscriptionLoginHandler(transport);
        expect((await otherSession({ action: 'status', flowId: 'flow-a' })).ok).toBe(false);
    });

    it('cancels at the owner, prevents reuse, and expires unattended flows', async () => {
        const { handler, transport, advance } = fixture();
        await handler({ action: 'start' });
        advance(10 * 60_000);
        expect(await handler({ action: 'status', flowId: 'flow-a' })).toMatchObject({ ok: false, error: expect.stringContaining('expired') });
        expect(transport).toHaveBeenCalledWith('/api/oauth/cancel', { flowId: 'flow-a' });
        expect((await handler({ action: 'complete', flowId: 'flow-a', callback: 'secret#state-a' })).ok).toBe(false);
    });

    it('serializes complete/cancel and requires persisted success, not a callback acknowledgement', async () => {
        const { handler, transport } = fixture();
        await handler({ action: 'start' });
        transport.mockImplementation(async path => path === '/subscription/policy' ? policy : { status: 'pending' });
        expect(await handler({ action: 'complete', flowId: 'flow-a', callback: 'secret#state-a' }))
            .toMatchObject({ status: 'pending' });
        expect(await handler({ action: 'cancel', flowId: 'flow-a' })).toEqual({ ok: true, status: 'cancelled' });
        expect((await handler({ action: 'status', flowId: 'flow-a' })).ok).toBe(false);
    });

    it('redacts unexpected upstream errors, including errors containing callback/token data', async () => {
        const { handler, transport } = fixture();
        await handler({ action: 'start' });
        transport.mockRejectedValue(new Error('secret-code#state-a token=private-token'));
        const result = await handler({ action: 'complete', flowId: 'flow-a', callback: 'secret-code#state-a' });
        expect(result.ok).toBe(false);
        expect(JSON.stringify(result)).not.toMatch(/secret-code|private-token|state-a/);
    });

    it.each(['ready', 'usage_unverified', 'extra_usage_enabled'])('reports saved tokens separately from routing readiness (%s)', async routingStatus => {
        const { handler, transport } = fixture();
        await handler({ action: 'start' });
        transport.mockImplementation(async path => path === '/subscription/policy' ? policy
            : { status: 'success', accountId: 'account-a', routingStatus, errorMessage: 'untrusted code/token detail' });
        const result = await handler({ action: 'complete', flowId: 'flow-a', callback: 'secret-code#state-a' });
        expect(result).toEqual({ ok: true, status: 'success', flowId: 'flow-a', accountId: 'account-a', routingStatus });
    });
});

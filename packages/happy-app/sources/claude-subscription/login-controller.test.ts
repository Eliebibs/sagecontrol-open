import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    SubscriptionLoginController,
    isClaudeSubscriptionLoginUrl,
    type SubscriptionLoginRequest,
    type SubscriptionLoginResponse,
} from './login-controller';

const LOGIN_QUERY = '?client_id=test&state=example&scope=user%3Aprofile%20user%3Ainference&code_challenge_method=S256';
const LOGIN_URL = `https://claude.ai/oauth/authorize${LOGIN_QUERY}`;
const PENDING: SubscriptionLoginResponse = { ok: true, status: 'pending', flowId: 'flow-1', url: LOGIN_URL };
const SUCCESS: SubscriptionLoginResponse = { ok: true, status: 'success' };
const CANCELLED: SubscriptionLoginResponse = { ok: true, status: 'cancelled' };

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((finish) => { resolve = finish; });
    return { promise, resolve };
}

describe('subscription login controller', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('accepts both subscription consent endpoints with PKCE and inference scope', () => {
        expect(isClaudeSubscriptionLoginUrl(LOGIN_URL)).toBe(true);
        expect(isClaudeSubscriptionLoginUrl(`https://claude.com/cai/oauth/authorize${LOGIN_QUERY}`)).toBe(true);
    });

    it('only reports connected after host confirms completion and retains no callback', async () => {
        const callback = 'private-code#private-state';
        const rpc = vi.fn(async (request: SubscriptionLoginRequest) => request.action === 'start' ? PENDING : SUCCESS);
        const login = new SubscriptionLoginController(rpc);
        const observed: string[] = [];
        login.subscribe(() => observed.push(JSON.stringify(login.getSnapshot())));
        await login.start();
        expect(login.getSnapshot()).toEqual({ phase: 'pending', url: LOGIN_URL });
        await login.complete(callback);
        expect(rpc).toHaveBeenLastCalledWith({ action: 'complete', flowId: 'flow-1', callback });
        expect(login.getSnapshot()).toEqual({ phase: 'success' });
        expect(observed.join('')).not.toContain(callback);
        login.dispose();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(rpc).toHaveBeenCalledTimes(2);
    });

    it('detects remote browser completion with bounded status polling', async () => {
        const rpc = vi.fn(async (request: SubscriptionLoginRequest) => request.action === 'start' ? PENDING : SUCCESS);
        const login = new SubscriptionLoginController(rpc);
        await login.start();
        await vi.advanceTimersByTimeAsync(3_000);
        expect(rpc).toHaveBeenLastCalledWith({ action: 'status', flowId: 'flow-1' });
        expect(login.getSnapshot().phase).toBe('success');
        await vi.advanceTimersByTimeAsync(60_000);
        expect(rpc).toHaveBeenCalledTimes(2);
        login.dispose();
    });

    it.each(['ready', 'usage_unverified', 'extra_usage_enabled'] as const)('preserves safe routing status %s after login', async (routingStatus) => {
        const rpc = vi.fn(async (request: SubscriptionLoginRequest) => request.action === 'start' ? PENDING : { ...SUCCESS, routingStatus });
        const login = new SubscriptionLoginController(rpc);
        await login.start();
        await login.complete('private-callback');
        expect(login.getSnapshot()).toEqual({ phase: 'success', routingStatus });
        login.dispose();
    });

    it('ignores an older poll while completing the manual code', async () => {
        const poll = deferred<SubscriptionLoginResponse>();
        const rpc = vi.fn((request: SubscriptionLoginRequest) => request.action === 'status'
            ? poll.promise : Promise.resolve(request.action === 'start' ? PENDING : SUCCESS));
        const login = new SubscriptionLoginController(rpc);
        await login.start();
        await vi.advanceTimersByTimeAsync(3_000);
        await login.complete('private-callback');
        poll.resolve({ ok: false, status: 'error' });
        await vi.advanceTimersByTimeAsync(0);
        expect(login.getSnapshot().phase).toBe('success');
        login.dispose();
    });

    it('closing cancels only its flow and ignores late status results', async () => {
        const poll = deferred<SubscriptionLoginResponse>();
        const rpc = vi.fn((request: SubscriptionLoginRequest) => request.action === 'status'
            ? poll.promise : Promise.resolve(request.action === 'start' ? PENDING : CANCELLED));
        const login = new SubscriptionLoginController(rpc);
        const listener = vi.fn();
        login.subscribe(listener);
        await login.start();
        await vi.advanceTimersByTimeAsync(3_000);
        login.dispose();
        const notifications = listener.mock.calls.length;
        expect(rpc).toHaveBeenLastCalledWith({ action: 'cancel', flowId: 'flow-1' });
        poll.resolve(SUCCESS);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(listener).toHaveBeenCalledTimes(notifications);
        expect(rpc).toHaveBeenCalledTimes(3);
    });

    it('cancels a flow created after its dialog has closed', async () => {
        const start = deferred<SubscriptionLoginResponse>();
        const rpc = vi.fn((request: SubscriptionLoginRequest) => request.action === 'start'
            ? start.promise : Promise.resolve(CANCELLED));
        const login = new SubscriptionLoginController(rpc);
        const starting = login.start();
        login.dispose();
        start.resolve(PENDING);
        await starting;
        expect(rpc).toHaveBeenLastCalledWith({ action: 'cancel', flowId: 'flow-1' });
    });

    it('expires instead of polling forever and supports a fresh login', async () => {
        const rpc = vi.fn(async (request: SubscriptionLoginRequest) => request.action === 'cancel' ? CANCELLED : PENDING);
        const login = new SubscriptionLoginController(rpc);
        await login.start();
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        expect(login.getSnapshot()).toMatchObject({ phase: 'error', error: expect.stringContaining('expired') });
        expect(rpc).toHaveBeenLastCalledWith({ action: 'cancel', flowId: 'flow-1' });
        const requests = rpc.mock.calls.length;
        await vi.advanceTimersByTimeAsync(60_000);
        expect(rpc).toHaveBeenCalledTimes(requests);
        await login.start();
        expect(login.getSnapshot().phase).toBe('pending');
        login.dispose();
    });

    it('times out an unreachable host without leaking transport errors', async () => {
        const rpc = vi.fn(() => new Promise<SubscriptionLoginResponse>(() => {}));
        const login = new SubscriptionLoginController(rpc);
        const starting = login.start();
        await vi.advanceTimersByTimeAsync(30_000);
        await starting;
        expect(login.getSnapshot()).toMatchObject({ phase: 'error', error: expect.stringContaining('host is online') });
        login.dispose();
    });

    it('does not expose raw server errors that could echo a submitted callback', async () => {
        const rpc = vi.fn(async (request: SubscriptionLoginRequest) => request.action === 'start' ? PENDING
            : { ok: false, status: 'error' as const, error: 'private-code#private-state' });
        const login = new SubscriptionLoginController(rpc);
        await login.start();
        await login.complete('private-code#private-state');
        expect(login.getSnapshot().phase).toBe('error');
        expect(JSON.stringify(login.getSnapshot())).not.toContain('private-code');
        login.dispose();
    });

    it.each([undefined, 'http://claude.ai/oauth/authorize', 'https://claude.ai.evil.com/oauth/authorize',
        'https://console.anthropic.com/oauth/authorize', 'https://claude.ai/redirect',
        'javascript:alert(1)', 'https://user:pass@claude.ai/oauth/authorize',
        LOGIN_URL.replace('user%3Aprofile', 'org%3Acreate_api_key'),
        `${LOGIN_URL}&scope=org%3Acreate_api_key`, `${LOGIN_URL}&state=other`,
        LOGIN_URL.replace('S256', 'plain'), LOGIN_URL.replace('user%3Ainference', 'user%3Aprofile'),
    ])('rejects non-subscription links %j', async (url) => {
        expect(isClaudeSubscriptionLoginUrl(url)).toBe(false);
        const rpc = vi.fn(async () => ({ ...PENDING, url }));
        const login = new SubscriptionLoginController(rpc);
        await login.start();
        expect(login.getSnapshot()).toMatchObject({ phase: 'error' });
        expect(login.getSnapshot().url).toBeUndefined();
        login.dispose();
    });
});

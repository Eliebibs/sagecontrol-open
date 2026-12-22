import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
    submitFeedback,
    flushQueue,
    clearQueue,
    queueLength,
    feedbackBaseUrl,
} from './feedbackClient';

const g = globalThis as any;
const session = vi.hoisted(() => vi.fn());
vi.mock('../auth/AuthContext', () => ({ getCurrentAuth: session }));
vi.mock('../sync/serverConfig', () => ({ getServerUrl: () => 'https://relay.example' }));

function tokenGatedFetch(seen: { tokens: (string | null)[] }) {
    return vi.fn(async (_url: string, init: any) => {
        const token = init?.headers?.['x-feedback-token'] ?? null;
        seen.tokens.push(token);
        if (!token) {
            return { ok: false, status: 401, json: async () => ({ error: 'missing or bad x-feedback-token' }) };
        }
        return { ok: true, status: 201, json: async () => ({ id: 'fb_test_1' }) };
    });
}

describe('feedbackClient auth', () => {
    beforeEach(() => {
        clearQueue();
        delete g.__sageFeedbackBaseUrl;
        delete g.__sageFeedbackToken;
        delete process.env.EXPO_PUBLIC_FEEDBACK_TOKEN;
        delete process.env.EXPO_PUBLIC_FEEDBACK_URL;
    });

    afterEach(() => {
        clearQueue();
        delete g.__sageFeedbackBaseUrl;
        delete g.__sageFeedbackToken;
        vi.restoreAllMocks();
    });

    it('uses account auth on the owner route without distributing queue credentials', async () => {
        session.mockReturnValueOnce({ credentials: { token: 'owner' } });
        g.fetch = vi.fn(async () => Response.json({ id: 'entry' }, { status: 201 }));
        expect((await submitFeedback({ notes: 'hi', screenshot: null, state: {} })).ok).toBe(true);
        expect(g.fetch).toHaveBeenCalledWith('https://relay.example/v1/owner/feedback', expect.objectContaining({
            redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }
        }));
    });

    it('sends the runtime override token when the env has none (dev/desktop build)', async () => {
        const seen = { tokens: [] as (string | null)[] };
        g.fetch = tokenGatedFetch(seen);
        g.__sageFeedbackToken = 'runtime-token-value';

        const res = await submitFeedback({ notes: 'from desktop', screenshot: null, state: {} });

        expect(res.ok).toBe(true);
        expect(res.queued).toBe(false);
        expect(seen.tokens).toEqual(['runtime-token-value']);
        expect(queueLength()).toBe(0);
    });

    it('the runtime override beats a stale baked-in token', async () => {
        process.env.EXPO_PUBLIC_FEEDBACK_TOKEN = 'stale-token';
        const seen = { tokens: [] as (string | null)[] };
        g.fetch = tokenGatedFetch(seen);
        g.__sageFeedbackToken = 'rotated-token';

        await submitFeedback({ notes: 'x', screenshot: null, state: {} });

        expect(seen.tokens).toEqual(['rotated-token']);
    });

    it('queues (never loses) an entry the server rejects, and redelivers it once a token is set', async () => {
        const seen = { tokens: [] as (string | null)[] };
        g.fetch = tokenGatedFetch(seen);

        const res = await submitFeedback({ notes: 'lost one', screenshot: null, state: {} });
        expect(res.ok).toBe(false);
        expect(res.queued).toBe(true);
        expect(queueLength()).toBe(1);

        g.__sageFeedbackToken = 'runtime-token-value';
        const flushed = await flushQueue();
        expect(flushed.delivered).toBe(1);
        expect(queueLength()).toBe(0);
    });

    it('reports a rejected-auth failure as auth, not as a service outage', async () => {
        const seen = { tokens: [] as (string | null)[] };
        g.fetch = tokenGatedFetch(seen);

        const res = await submitFeedback({ notes: 'x', screenshot: null, state: {} });

        expect(res.ok).toBe(false);
        expect(res.queued).toBe(true);
        expect(res.reason).toBe('auth');
    });

    it('reports an unreachable service as offline', async () => {
        g.fetch = vi.fn(async () => { throw new Error('network down'); });

        const res = await submitFeedback({ notes: 'x', screenshot: null, state: {} });

        expect(res.ok).toBe(false);
        expect(res.queued).toBe(true);
        expect(res.reason).toBe('offline');
    });

    it('runtime base url override still wins over the env', () => {
        process.env.EXPO_PUBLIC_FEEDBACK_URL = 'https://from-env.example';
        g.__sageFeedbackBaseUrl = 'http://127.0.0.1:4477';
        expect(feedbackBaseUrl()).toBe('http://127.0.0.1:4477');
    });
});

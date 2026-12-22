import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchThink = vi.fn();
const getCredentials = vi.fn();

vi.mock('@/sync/apiVoice', () => ({ fetchThink: (...a: unknown[]) => fetchThink(...a) }));
vi.mock('@/auth/tokenStorage', () => ({ TokenStorage: { getCredentials: () => getCredentials() } }));

import { think } from './think';
import { THINK_CONTEXT_MAX_CHARS, THINK_QUESTION_MAX_CHARS } from '@slopus/happy-wire';

beforeEach(() => {
    fetchThink.mockReset();
    getCredentials.mockReset();
    getCredentials.mockResolvedValue({ token: 'tok' });
});

describe('think', () => {
    it('returns the answer as the spoken message', async () => {
        fetchThink.mockResolvedValue({ ok: true, answer: 'Seventeen times twenty-three is 391.', elapsedMs: 1200 });
        const r = await think({ question: 'What is 17 times 23?' });
        expect(r.ok).toBe(true);
        expect(r.message).toContain('391');
    });

    it('passes context through when given, and omits it when not', async () => {
        fetchThink.mockResolvedValue({ ok: true, answer: 'ok' });
        await think({ question: 'q', context: 'Jane runs ops.' });
        expect(fetchThink).toHaveBeenCalledWith({ token: 'tok' }, { question: 'q', context: 'Jane runs ops.' });

        fetchThink.mockClear();
        await think({ question: 'q' });
        expect(fetchThink).toHaveBeenCalledWith({ token: 'tok' }, { question: 'q' });
    });

    it('refuses an empty question without a round trip', async () => {
        const r = await think({ question: '   ' });
        expect(r.ok).toBe(false);
        expect(fetchThink).not.toHaveBeenCalled();
    });

    it('trims over-long input rather than failing the turn', async () => {
        fetchThink.mockResolvedValue({ ok: true, answer: 'ok' });
        await think({ question: 'q'.repeat(THINK_QUESTION_MAX_CHARS * 2), context: 'c'.repeat(THINK_CONTEXT_MAX_CHARS * 2) });
        const [, body] = fetchThink.mock.calls[0];
        expect(body.question.length).toBe(THINK_QUESTION_MAX_CHARS);
        expect(body.context.length).toBe(THINK_CONTEXT_MAX_CHARS);
    });

    it('speaks the relay’s refusal (rate limit) rather than throwing', async () => {
        fetchThink.mockResolvedValue({ ok: false, error: 'You are thinking too fast — wait about 12 seconds.' });
        const r = await think({ question: 'q' });
        expect(r.ok).toBe(false);
        expect(r.message).toContain('thinking too fast');
    });

    it('handles an ok response with no answer', async () => {
        fetchThink.mockResolvedValue({ ok: true });
        const r = await think({ question: 'q' });
        expect(r.ok).toBe(false);
        expect(typeof r.message).toBe('string');
        expect(r.message.length).toBeGreaterThan(0);
    });

    it('says so when not signed in, instead of calling the relay', async () => {
        getCredentials.mockResolvedValue(null);
        const r = await think({ question: 'q' });
        expect(r.ok).toBe(false);
        expect(r.message).toContain('not signed in');
        expect(fetchThink).not.toHaveBeenCalled();
    });

    it('reports elapsed time — the whole justification is that it is fast', async () => {
        fetchThink.mockResolvedValue({ ok: true, answer: 'ok' });
        const r = await think({ question: 'q' });
        expect(typeof r.elapsedMs).toBe('number');
    });
});

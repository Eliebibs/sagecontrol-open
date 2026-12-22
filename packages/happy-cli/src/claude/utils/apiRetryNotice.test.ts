import { describe, expect, it } from 'vitest';
import { apiRetryNotice, createApiRetryNotifier } from './apiRetryNotice';

const retry = (attempt: number, overrides: Partial<Parameters<typeof apiRetryNotice>[0]> = {}) => ({
    attempt,
    max_retries: 10,
    retry_delay_ms: 5_500,
    error_status: 429 as number | null,
    error: 'rate_limit',
    ...overrides,
});

describe('apiRetryNotice', () => {
    it('names a rate limit and says it is retrying', () => {
        expect(apiRetryNotice(retry(1), true)).toBe(
            'Claude is rate-limited (429). Retrying automatically: attempt 1 of 10, next try in 6s. Press Stop to give up.',
        );
    });

    it('describes overload and connection failures', () => {
        expect(apiRetryNotice(retry(1, { error_status: 529, error: 'overloaded' }), true)).toMatch(/^Claude is overloaded \(529\)/);
        expect(apiRetryNotice(retry(1, { error_status: null, error: 'unknown' }), true)).toMatch(/^Claude API is not responding/);
    });

    it('stays quiet mid-burst and speaks up on the last attempt', () => {
        expect(apiRetryNotice(retry(4), false)).toBeNull();
        expect(apiRetryNotice(retry(10, { retry_delay_ms: 90_000 }), false)).toBe(
            'Claude is rate-limited (429). Still failing, so this is the last retry, in 2m.',
        );
    });
});

describe('createApiRetryNotifier', () => {
    it('emits once per burst and again after progress resets it', () => {
        const emitted: string[] = [];
        const notifier = createApiRetryNotifier((m) => emitted.push(m));
        notifier.onRetry(retry(1));
        notifier.onRetry(retry(2));
        notifier.onRetry(retry(3));
        expect(emitted).toHaveLength(1);

        notifier.reset();
        notifier.onRetry(retry(1));
        expect(emitted).toHaveLength(2);
    });
});

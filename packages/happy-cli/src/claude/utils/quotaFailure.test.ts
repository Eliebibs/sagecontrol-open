import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseQuotaFailure } from './quotaFailure';

const COOLING_DOWN =
    "All Anthropic accounts are cooling down for quota 'anthropic_top'. Reset at 2026-08-07T12:00:00.";
const SELECTION_FAILED =
    '3 Anthropic accounts exist, but none are selectable for claude-opus-5/anthropic_top; statuses: active=3. '
    + 'Model quota: anthropic_top cooldown excluded 2 accounts until 2026-08-07T12:00:00; 1 account remained after '
    + 'the anthropic_top prefilter. Limits reset at 2026-08-07T12:00:00.';

afterEach(() => {
    vi.useRealTimers();
});

function freezeTo(iso: string) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(iso));
}

describe('parseQuotaFailure', () => {
    it('recognises a pool cooldown and recovers the reset time', () => {
        freezeTo('2026-08-05T01:08:20Z');
        const failure = parseQuotaFailure(new Error(COOLING_DOWN));

        expect(failure).not.toBeNull();
        expect(failure!.message).toContain('cooling down for quota');
        expect(failure!.resetAt).toBe(Math.floor(Date.parse('2026-08-07T12:00:00') / 1000));
    });

    it('recognises a selection failure', () => {
        freezeTo('2026-08-05T01:08:20Z');
        const failure = parseQuotaFailure(new Error(SELECTION_FAILED));

        expect(failure).not.toBeNull();
        expect(failure!.resetAt).toBeDefined();
    });

    it('recognises a bare 429', () => {
        expect(parseQuotaFailure(new Error('Upstream returned HTTP 429'))).not.toBeNull();
    });

    it('ignores a reset that has already passed', () => {
        freezeTo('2026-08-14T00:00:00Z');
        const failure = parseQuotaFailure(new Error(COOLING_DOWN));

        expect(failure).not.toBeNull();
        expect(failure!.resetAt).toBeUndefined();
    });

    it('leaves ordinary launch failures alone', () => {
        expect(parseQuotaFailure(new Error('Process exited unexpectedly'))).toBeNull();
        expect(parseQuotaFailure(new Error('spawn claude ENOENT'))).toBeNull();
        expect(parseQuotaFailure(new Error('Invalid API key'))).toBeNull();
    });

    it('does not mistake an unrelated number for a status code', () => {
        expect(parseQuotaFailure(new Error('wrote 4290 bytes'))).toBeNull();
        expect(parseQuotaFailure(new Error('token budget 1429 exceeded for tool'))).toBeNull();
    });

    it('ignores non-Error values and empty messages', () => {
        expect(parseQuotaFailure('rate_limit_error')).toBeNull();
        expect(parseQuotaFailure(null)).toBeNull();
        expect(parseQuotaFailure(new Error('   '))).toBeNull();
    });

    it('strips ANSI and collapses whitespace so the app can render one line', () => {
        const noisy = new Error('\u001b[31mrate_limit_error\u001b[0m:\n   pool exhausted\n\n');
        const failure = parseQuotaFailure(noisy);

        expect(failure!.message).toBe('rate_limit_error: pool exhausted');
    });
});

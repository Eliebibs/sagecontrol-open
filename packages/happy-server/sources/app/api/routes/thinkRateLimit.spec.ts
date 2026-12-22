import { describe, it, expect } from 'vitest';
import { ThinkRateLimiter } from './thinkRateLimit';

describe('ThinkRateLimiter', () => {
    it('allows up to the limit, then denies', () => {
        const limiter = new ThinkRateLimiter(3, 60_000);
        expect(limiter.take('u1', 1000).allowed).toBe(true);
        expect(limiter.take('u1', 1001).allowed).toBe(true);
        expect(limiter.take('u1', 1002).allowed).toBe(true);
        expect(limiter.take('u1', 1003).allowed).toBe(false);
    });

    it('counts down remaining so the caller can see the budget', () => {
        const limiter = new ThinkRateLimiter(3, 60_000);
        expect(limiter.take('u1', 1000).remaining).toBe(2);
        expect(limiter.take('u1', 1001).remaining).toBe(1);
        expect(limiter.take('u1', 1002).remaining).toBe(0);
    });

    it('is per user — one runaway model does not lock out anyone else', () => {
        const limiter = new ThinkRateLimiter(2, 60_000);
        limiter.take('runaway', 1000);
        limiter.take('runaway', 1001);
        expect(limiter.take('runaway', 1002).allowed).toBe(false);
        expect(limiter.take('someone-else', 1002).allowed).toBe(true);
    });

    it('frees up as calls age out of the window', () => {
        const limiter = new ThinkRateLimiter(2, 60_000);
        limiter.take('u1', 1000);
        limiter.take('u1', 2000);
        expect(limiter.take('u1', 3000).allowed).toBe(false);
        expect(limiter.take('u1', 61_500).allowed).toBe(true);
        expect(limiter.take('u1', 61_600).allowed).toBe(false);
    });

    it('reports when to retry, from the OLDEST call in the window', () => {
        const limiter = new ThinkRateLimiter(2, 60_000);
        limiter.take('u1', 10_000);
        limiter.take('u1', 20_000);
        const denied = limiter.take('u1', 30_000);
        expect(denied.allowed).toBe(false);
        expect(denied.retryAfterMs).toBe(40_000);
    });

    it('does not permit a double burst across a window boundary', () => {
        const limiter = new ThinkRateLimiter(5, 60_000);
        for (let i = 0; i < 5; i++) limiter.take('u1', 59_000 + i);
        expect(limiter.take('u1', 60_100).allowed).toBe(false);
    });

    it('a denied call does not consume budget or push the window forward', () => {
        const limiter = new ThinkRateLimiter(1, 60_000);
        limiter.take('u1', 1000);
        limiter.take('u1', 30_000);
        limiter.take('u1', 50_000);
        expect(limiter.take('u1', 61_500).allowed).toBe(true);
    });

    it('prunes users who have gone quiet, so the map does not grow forever', () => {
        const limiter = new ThinkRateLimiter(5, 60_000);
        limiter.take('u1', 1000);
        limiter.take('u2', 1000);
        expect(limiter.size).toBe(2);
        limiter.prune(1500);
        expect(limiter.size).toBe(2);
        limiter.prune(100_000);
        expect(limiter.size).toBe(0);
    });
});

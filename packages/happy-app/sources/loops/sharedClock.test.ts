import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __clock, subscribeClock } from './sharedClock';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('sharedClock', () => {
    it('runs one timer while subscribed and STOPS when the last subscriber leaves', () => {
        expect(__clock.isRunning()).toBe(false);
        expect(__clock.subscriberCount()).toBe(0);

        const unsub = subscribeClock(1000, () => {});
        expect(__clock.isRunning()).toBe(true);
        expect(__clock.subscriberCount()).toBe(1);
        expect(__clock.periodMs()).toBe(1000);

        unsub();
        expect(__clock.isRunning()).toBe(false);
        expect(__clock.subscriberCount()).toBe(0);
    });

    it('fires a subscriber on its own cadence', () => {
        const cb = vi.fn();
        const unsub = subscribeClock(1000, cb);
        vi.advanceTimersByTime(3000);
        expect(cb).toHaveBeenCalledTimes(3);
        unsub();
    });

    it('a coarse subscriber is not re-notified every fine tick', () => {
        const fine = vi.fn();
        const coarse = vi.fn();
        const u1 = subscribeClock(1000, fine);
        const u2 = subscribeClock(30_000, coarse);
        expect(__clock.periodMs()).toBe(1000);
        vi.advanceTimersByTime(30_000);
        expect(fine).toHaveBeenCalledTimes(30);
        expect(coarse).toHaveBeenCalledTimes(1);
        u1();
        u2();
        expect(__clock.isRunning()).toBe(false);
    });

    it('drops back to the coarse period when the fine subscriber unmounts', () => {
        const u1 = subscribeClock(1000, () => {});
        const u2 = subscribeClock(30_000, () => {});
        expect(__clock.periodMs()).toBe(1000);
        u1();
        expect(__clock.periodMs()).toBe(30_000);
        expect(__clock.isRunning()).toBe(true);
        u2();
        expect(__clock.isRunning()).toBe(false);
    });
});

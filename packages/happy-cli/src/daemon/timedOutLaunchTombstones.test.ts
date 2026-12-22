import { describe, expect, it, vi } from 'vitest';

import { TimedOutLaunchTombstones } from './timedOutLaunchTombstones';

describe('TimedOutLaunchTombstones', () => {
  it('quarantines all webhooks for a reused PID until the TTL expires', async () => {
    vi.useFakeTimers();
    try {
      const tombstones = new TimedOutLaunchTombstones(60_000);
      tombstones.remember(123);

      expect(tombstones.has(123)).toBe(true);
      await vi.advanceTimersByTimeAsync(59_999);
      expect(tombstones.has(123)).toBe(true);
      await vi.advanceTimersByTimeAsync(1);
      expect(tombstones.has(123)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

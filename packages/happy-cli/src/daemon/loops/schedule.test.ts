import { describe, it, expect } from 'vitest';
import { computeNextFire, computeCronNextFire, parseCron } from './schedule';

const iso = (s: string) => Date.parse(s);

describe('computeNextFire — interval', () => {
  it('fires one interval after the anchor when now === anchor', () => {
    const anchor = iso('2026-08-01T00:00:00.000Z');
    const next = computeNextFire({ kind: 'interval', seconds: 60 }, anchor, anchor);
    expect(next).toBe(anchor + 60_000);
  });

  it('advances to the next slot strictly after now, aligned to the anchor', () => {
    const anchor = iso('2026-08-01T00:00:00.000Z');
    const next = computeNextFire({ kind: 'interval', seconds: 60 }, anchor + 90_000, anchor);
    expect(next).toBe(anchor + 120_000);
  });

  it('returns the anchor when now is before it', () => {
    const anchor = iso('2026-08-01T00:00:00.000Z');
    const next = computeNextFire({ kind: 'interval', seconds: 60 }, anchor - 5_000, anchor);
    expect(next).toBe(anchor);
  });

  it('is strictly increasing (never returns now itself on a slot boundary)', () => {
    const anchor = iso('2026-08-01T00:00:00.000Z');
    const onSlot = anchor + 120_000;
    const next = computeNextFire({ kind: 'interval', seconds: 60 }, onSlot, anchor);
    expect(next).toBe(onSlot + 60_000);
  });
});

describe('computeNextFire — once', () => {
  it('returns the instant when it is in the future', () => {
    const at = '2026-08-01T12:00:00.000Z';
    const next = computeNextFire({ kind: 'once', at }, iso('2026-08-01T00:00:00.000Z'), 0);
    expect(next).toBe(iso(at));
  });

  it('returns null once the instant has passed (no next fire)', () => {
    const at = '2026-08-01T12:00:00.000Z';
    const next = computeNextFire({ kind: 'once', at }, iso('2026-08-01T13:00:00.000Z'), 0);
    expect(next).toBeNull();
  });

  it('returns null for an unparseable instant', () => {
    expect(computeNextFire({ kind: 'once', at: 'not-a-date' }, 0, 0)).toBeNull();
  });
});

describe('parseCron', () => {
  it('parses wildcards, lists, ranges and steps', () => {
    const f = parseCron('*/15 9-17 * * 1-5');
    expect([...f.minute].sort((a, b) => a - b)).toEqual([0, 15, 30, 45]);
    expect([...f.hour].sort((a, b) => a - b)).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(f.domRestricted).toBe(false);
    expect(f.dowRestricted).toBe(true);
    expect([...f.dow].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });

  it('normalizes day-of-week 7 to 0 (Sunday)', () => {
    const f = parseCron('0 0 * * 7');
    expect([...f.dow]).toEqual([0]);
  });

  it('rejects wrong field counts and out-of-range values', () => {
    expect(() => parseCron('* * * *')).toThrow();
    expect(() => parseCron('60 * * * *')).toThrow();
    expect(() => parseCron('* 24 * * *')).toThrow();
  });
});

describe('computeCronNextFire', () => {
  it('finds the next matching minute (every 15 min)', () => {
    const after = iso('2026-08-01T10:07:00.000Z');
    const next = computeCronNextFire('*/15 * * * *', after);
    expect(next).not.toBeNull();
    expect(new Date(next!).getMinutes() % 15).toBe(0);
    expect(next! - after).toBeGreaterThan(0);
    expect(next! - after).toBeLessThanOrEqual(15 * 60_000);
  });

  it('advances at least one minute (strictly after)', () => {
    const after = iso('2026-08-01T10:00:00.000Z');
    const next = computeCronNextFire('* * * * *', after);
    expect(next).toBe(after + 60_000);
  });

  it('handles a specific daily time', () => {
    const after = iso('2026-08-01T10:00:00.000Z');
    const next = computeCronNextFire('30 3 * * *', after);
    const d = new Date(next!);
    expect(d.getHours()).toBe(3);
    expect(d.getMinutes()).toBe(30);
  });
});

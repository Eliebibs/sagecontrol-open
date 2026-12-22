import { describe, it, expect } from 'vitest';
import { resolveScheduledTheme, nextScheduleBoundary } from './themeSchedule';

const at = (h: number, m: number) => new Date(2026, 7, 10, h, m, 30);

describe('resolveScheduledTheme', () => {
    it('is dark before the morning boundary', () => {
        expect(resolveScheduledTheme(at(0, 0))).toBe('dark');
        expect(resolveScheduledTheme(at(8, 9))).toBe('dark');
    });

    it('turns light at exactly 08:10', () => {
        expect(resolveScheduledTheme(at(8, 10))).toBe('light');
    });

    it('stays light through the day', () => {
        expect(resolveScheduledTheme(at(12, 0))).toBe('light');
        expect(resolveScheduledTheme(at(18, 29))).toBe('light');
    });

    it('turns dark at exactly 18:30', () => {
        expect(resolveScheduledTheme(at(18, 30))).toBe('dark');
        expect(resolveScheduledTheme(at(23, 59))).toBe('dark');
    });
});

describe('nextScheduleBoundary', () => {
    it('before dawn points at 08:10 today', () => {
        const b = nextScheduleBoundary(at(6, 0));
        expect([b.getHours(), b.getMinutes(), b.getDate()]).toEqual([8, 10, 10]);
    });

    it('during the day points at 18:30 today', () => {
        const b = nextScheduleBoundary(at(12, 0));
        expect([b.getHours(), b.getMinutes(), b.getDate()]).toEqual([18, 30, 10]);
    });

    it('in the evening points at 08:10 tomorrow', () => {
        const b = nextScheduleBoundary(at(20, 0));
        expect([b.getHours(), b.getMinutes(), b.getDate()]).toEqual([8, 10, 11]);
    });

    it('is always strictly in the future', () => {
        for (const [h, m] of [[0, 0], [8, 9], [8, 10], [18, 29], [18, 30], [23, 59]] as const) {
            expect(nextScheduleBoundary(at(h, m)).getTime()).toBeGreaterThan(at(h, m).getTime());
        }
    });
});

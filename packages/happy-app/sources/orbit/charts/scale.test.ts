import { describe, expect, it } from 'vitest';
import { arcPath, areaPath, compactNumber, extentWithZero, formatValue, labelIndices, linePath, niceTicks, pieSlices, stackedExtent, yScale } from './scale';

describe('extents', () => {
    it('always include zero so bars have a baseline', () => {
        expect(extentWithZero([3, 8, 5])).toEqual({ min: 0, max: 8 });
        expect(extentWithZero([-4, -1])).toEqual({ min: -4, max: 0 });
        expect(extentWithZero([2, 2])).toEqual({ min: 0, max: 2 });
        expect(extentWithZero([0, 0])).toEqual({ min: 0, max: 1 });
    });
    it('stack positive and negative parts separately', () => {
        expect(stackedExtent([[1, 2], [3, -5]])).toEqual({ min: -5, max: 4 });
    });
});

describe('niceTicks', () => {
    it('picks 1-2-5 steps and spans the data with round numbers', () => {
        expect(niceTicks({ min: 0, max: 8 }).ticks).toEqual([0, 2, 4, 6, 8]);
        expect(niceTicks({ min: 0, max: 1234 }).ticks).toEqual([0, 500, 1000, 1500]);
        expect(niceTicks({ min: -4, max: 7 }, 4).ticks).toContain(0);
    });
    it('never spins on absurd or non-finite extents', () => {
        expect(niceTicks({ min: 0, max: Number.MAX_VALUE })).toEqual({ ticks: [0, 1], extent: { min: 0, max: 1 } });
        expect(niceTicks({ min: Number.NaN, max: 5 })).toEqual({ ticks: [0, 1], extent: { min: 0, max: 1 } });
        expect(niceTicks({ min: 0, max: 1e15 }, 4).ticks.length).toBeLessThanOrEqual(14);
    });
    it('returns the ticks\' span as the plot extent', () => {
        expect(niceTicks({ min: 0, max: 1234 }).extent).toEqual({ min: 0, max: 1500 });
    });
});

describe('formatting', () => {
    it('compacts like a dashboard, not a calculator', () => {
        expect(compactNumber(1234567)).toBe('1.2M');
        expect(compactNumber(15300)).toBe('15.3k');
        expect(compactNumber(1000)).toBe('1k');
        expect(compactNumber(342)).toBe('342');
        expect(compactNumber(4.26)).toBe('4.3');
        expect(compactNumber(0.123)).toBe('0.12');
        expect(compactNumber(-2500)).toBe('−2.5k');
        expect(compactNumber(0)).toBe('0');
    });
    it('places the unit where a reader expects it', () => {
        expect(formatValue(12400, '$')).toBe('$12.4k');
        expect(formatValue(-12400, '$')).toBe('−$12.4k');
        expect(formatValue(42, '%')).toBe('42%');
        expect(formatValue(900, 'ms')).toBe('900 ms');
        expect(formatValue(3, ' users')).toBe('3 users');
        expect(formatValue(7)).toBe('7');
    });
});

describe('geometry', () => {
    it('maps the extent onto the plot with y growing downward', () => {
        const y = yScale({ min: 0, max: 10 }, 10, 110);
        expect(y(0)).toBe(110);
        expect(y(10)).toBe(10);
        expect(y(5)).toBe(60);
    });
    it('builds line and area paths', () => {
        const pts = [{ x: 0, y: 10 }, { x: 10, y: 0 }];
        expect(linePath(pts)).toBe('M0.00 10.00 L10.00 0.00');
        expect(areaPath(pts, 20)).toBe('M0.00 10.00 L10.00 0.00 L10.00 20.00 L0.00 20.00 Z');
        expect(linePath([])).toBe('');
    });
    it('slices a pie from 12 o\'clock, skipping empty parts', () => {
        const s = pieSlices([1, 0, 3]);
        expect(s.map((x) => x.index)).toEqual([0, 2]);
        expect(s[0].start).toBeCloseTo(-Math.PI / 2);
        expect(s[0].fraction).toBeCloseTo(0.25);
        expect(s[1].end).toBeCloseTo(-Math.PI / 2 + Math.PI * 2);
        expect(pieSlices([0, -1])).toEqual([]);
    });
    it('draws a full circle as one sector without collapsing', () => {
        const d = arcPath(50, 50, 40, 20, -Math.PI / 2, Math.PI * 1.5);
        expect(d.startsWith('M50.00 10.00')).toBe(true);
        expect(d).toContain('A40 40 0 1 1');
    });
    it('thins x labels to fit, keeping first and last', () => {
        expect(labelIndices(5, 8)).toEqual([0, 1, 2, 3, 4]);
        expect(labelIndices(12, 4)).toEqual([0, 4, 8, 11]);
    });
});

import { describe, expect, it } from 'vitest';
import { chunk, orderByPriority, planMessageResync } from './bootSchedule';

const ids = (xs: Array<{ id: string }>) => xs.map((x) => x.id);

describe('orderByPriority', () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    it('puts priority ids first, in priority order, rest keep their order', () => {
        expect(ids(orderByPriority(items, ['c', 'a']))).toEqual(['c', 'a', 'b', 'd']);
    });
    it('ignores unknown and duplicate priority ids', () => {
        expect(ids(orderByPriority(items, ['zz', 'b', 'b']))).toEqual(['b', 'a', 'c', 'd']);
    });
    it('returns the input untouched when nothing matches', () => {
        expect(orderByPriority(items, ['zz'])).toBe(items);
        expect(orderByPriority(items, [])).toBe(items);
    });
});

describe('planMessageResync', () => {
    it('the viewed chat goes now; others (deduped) later', () => {
        expect(planMessageResync(['a', 'b', 'b', 'v'], 'v')).toEqual({ now: ['v'], later: ['a', 'b'] });
    });
    it('covers the viewed chat even when it has no messagesSync entry yet', () => {
        expect(planMessageResync([], 'v')).toEqual({ now: ['v'], later: [] });
    });
    it('no chat on screen: everything is later', () => {
        expect(planMessageResync(['a'], null)).toEqual({ now: [], later: ['a'] });
    });
});

describe('chunk', () => {
    it('splits by size', () => {
        expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
        expect(chunk([], 3)).toEqual([]);
    });
});

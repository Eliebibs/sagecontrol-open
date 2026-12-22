import { describe, expect, it } from 'vitest';
import { allSelected, initialSelectState, selectReducer, type SelectState } from './selectMode';
import { clampRowSwipe, ROW_DELETE_REVEAL, rowSwipeOutcome } from './swipe';

const on: SelectState = { active: true, selected: [] };

describe('selectReducer', () => {
    it('enter / exit', () => {
        expect(selectReducer(initialSelectState, { type: 'enter' })).toEqual(on);
        expect(selectReducer({ active: true, selected: ['a'] }, { type: 'exit' })).toEqual(initialSelectState);
    });
    it('toggle only works while active, keeps tap order', () => {
        expect(selectReducer(initialSelectState, { type: 'toggle', id: 'a' })).toBe(initialSelectState);
        let s = selectReducer(on, { type: 'toggle', id: 'b' });
        s = selectReducer(s, { type: 'toggle', id: 'a' });
        expect(s.selected).toEqual(['b', 'a']);
        s = selectReducer(s, { type: 'toggle', id: 'b' });
        expect(s.selected).toEqual(['a']);
    });
    it('selectAll dedupes and clear empties', () => {
        const s = selectReducer(on, { type: 'selectAll', ids: ['a', 'b', 'a'] });
        expect(s.selected).toEqual(['a', 'b']);
        expect(allSelected(s, ['a', 'b'])).toBe(true);
        expect(allSelected(s, ['a', 'b', 'c'])).toBe(false);
        expect(allSelected(s, [])).toBe(false);
        expect(selectReducer(s, { type: 'clear' }).selected).toEqual([]);
    });
    it('prune drops vanished rows and keeps identity when nothing changed', () => {
        const s: SelectState = { active: true, selected: ['a', 'b'] };
        expect(selectReducer(s, { type: 'prune', ids: ['a'] }).selected).toEqual(['a']);
        expect(selectReducer(s, { type: 'prune', ids: ['a', 'b', 'c'] })).toBe(s);
    });
});

describe('row swipe', () => {
    it('rightward never moves or commits', () => {
        expect(clampRowSwipe(50, 400)).toBe(0);
        expect(rowSwipeOutcome(300, 400)).toBe('cancel');
    });
    it('clamps to the card width on the left', () => {
        expect(clampRowSwipe(-120, 400)).toBe(-120);
        expect(clampRowSwipe(-900, 400)).toBe(-400);
    });
    it('past 40 % deletes, mid drag reveals, tiny drag cancels', () => {
        expect(rowSwipeOutcome(-160, 400)).toBe('delete');
        expect(rowSwipeOutcome(-159, 400)).toBe('reveal');
        expect(rowSwipeOutcome(-ROW_DELETE_REVEAL / 2, 400)).toBe('reveal');
        expect(rowSwipeOutcome(-20, 400)).toBe('cancel');
    });
});

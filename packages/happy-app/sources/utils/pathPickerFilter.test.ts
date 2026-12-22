import { describe, it, expect } from 'vitest';
import { pathPickerItemMatches, type PathPickerFilterItem } from './pathPickerFilter';

const notes: PathPickerFilterItem = {
    key: '/Users/dev/projects/notes',
    label: 'Notes',
    subtitle: '~/projects/notes',
};
const acme: PathPickerFilterItem = {
    key: '/Users/dev/projects/acme',
    label: 'Acme',
    subtitle: '~/projects/acme',
};
const recent: PathPickerFilterItem = {
    key: '/Users/dev/Desktop/other-repo',
    label: '~/Desktop/other-repo',
};

describe('pathPickerItemMatches', () => {
    it('shows everything when the query is empty or whitespace', () => {
        expect(pathPickerItemMatches(notes, '', null)).toBe(true);
        expect(pathPickerItemMatches(acme, '   ', null)).toBe(true);
    });

    it('matches on the friendly name (case-insensitive)', () => {
        expect(pathPickerItemMatches(notes, 'not', null)).toBe(true);
        expect(pathPickerItemMatches(notes, 'NOTES', null)).toBe(true);
        expect(pathPickerItemMatches(acme, 'acm', null)).toBe(true);
    });

    it('matches on the path label / subtitle / absolute key', () => {
        expect(pathPickerItemMatches(recent, 'other-repo', null)).toBe(true);
        expect(pathPickerItemMatches(notes, 'projects', null)).toBe(true);
        expect(pathPickerItemMatches(acme, '/users/dev', null)).toBe(true);
    });

    it('filters out non-matching rows', () => {
        expect(pathPickerItemMatches(notes, 'acm', null)).toBe(false);
        expect(pathPickerItemMatches(acme, 'notes', null)).toBe(false);
        expect(pathPickerItemMatches(recent, 'zzz', null)).toBe(false);
    });

    it('always keeps the currently-selected row visible even if the query does not match', () => {
        expect(pathPickerItemMatches(notes, '~/projects/notes-nope', notes.key)).toBe(true);
        expect(pathPickerItemMatches(acme, '~/projects/notes-nope', notes.key)).toBe(false);
    });
});

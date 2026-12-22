import { describe, expect, it } from 'vitest';
import { joinSubtitle, pathBasename, statusDetail } from './headerModel';

describe('statusDetail', () => {
    it('drops the working word and the vibing filler, keeps the minutes', () => {
        expect(statusDetail('thinking', 'working · 17m · pondering…', true, 'working')).toBe('17m');
        expect(statusDetail('thinking', 'working · pondering…', true, 'Working')).toBe('');
    });

    it('keeps quota waits and queued counts', () => {
        expect(statusDetail('thinking', 'waiting for quota · resets 2:59 PM', true, 'working')).toBe('waiting for quota · resets 2:59 PM');
        expect(statusDetail('thinking', 'working · 2 queued', true, 'working')).toBe('2 queued');
    });

    it('says nothing for permission or quiet idle', () => {
        expect(statusDetail('permission_required', 'permission required', true, 'working')).toBe('');
        expect(statusDetail('waiting', 'online', false, 'working')).toBe('');
    });

    it('keeps last seen for a disconnected agent and a busy queue', () => {
        expect(statusDetail('disconnected', 'last seen 5m ago', true, 'working')).toBe('last seen 5m ago');
        expect(statusDetail('waiting', '3 queued', true, 'working')).toBe('3 queued');
    });
});

describe('subtitle helpers', () => {
    it('joins only the present parts', () => {
        expect(joinSubtitle(['sage', '', null, undefined, false, 'mini', 'Opus 5.5'])).toBe('sage · mini · Opus 5.5');
    });
    it('takes the last path segment', () => {
        expect(pathBasename('/Users/a/repos/sage/')).toBe('sage');
        expect(pathBasename(undefined)).toBe('');
    });
});

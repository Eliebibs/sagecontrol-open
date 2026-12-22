import { describe, expect, it } from 'vitest';
import {
    applyCompleted, applyDelta, createDictationBuffer, markWritten, rebase, renderDictation,
} from './dictationBuffer';

describe('dictationBuffer', () => {
    it('interim deltas grow the tail', () => {
        let b = createDictationBuffer('');
        b = applyDelta(b, 'a', 'hello');
        expect(renderDictation(b)).toBe('hello');
        b = applyDelta(b, 'a', ' wor');
        expect(renderDictation(b)).toBe('hello wor');
    });

    it('completed replaces the interim text and stays', () => {
        let b = createDictationBuffer('');
        b = applyDelta(b, 'a', 'helo wor');
        b = applyCompleted(b, 'a', ' hello world ');
        expect(renderDictation(b)).toBe('hello world');
        b = applyDelta(b, 'b', 'next');
        expect(renderDictation(b)).toBe('hello world next');
        b = applyCompleted(b, 'b', 'next thing');
        expect(renderDictation(b)).toBe('hello world next thing');
    });

    it('appends after typed text with one space, none after whitespace', () => {
        expect(renderDictation(applyDelta(createDictationBuffer('fix the'), 'a', 'bug'))).toBe('fix the bug');
        expect(renderDictation(applyDelta(createDictationBuffer('line\n'), 'a', 'two'))).toBe('line\ntwo');
    });

    it('late deltas for a completed segment are ignored', () => {
        let b = applyCompleted(createDictationBuffer(''), 'a', 'done');
        b = applyDelta(b, 'a', ' extra');
        expect(renderDictation(b)).toBe('done');
    });

    it('keeps first-heard order when segments complete out of order', () => {
        let b = createDictationBuffer('');
        b = applyDelta(b, 'a', 'one');
        b = applyDelta(b, 'b', 'two');
        b = applyCompleted(b, 'b', 'two');
        expect(renderDictation(b)).toBe('one two');
        b = applyCompleted(b, 'a', 'one');
        expect(renderDictation(b)).toBe('one two');
    });

    it('a manual edit becomes the new base and drops the in-flight tail', () => {
        let b = createDictationBuffer('');
        b = applyCompleted(b, 'a', 'hello');
        b = markWritten(b, renderDictation(b));
        b = applyDelta(b, 'b', 'wor');
        b = markWritten(b, renderDictation(b));
        b = rebase(b, 'hello there');
        expect(renderDictation(b)).toBe('hello there');
        b = applyDelta(b, 'c', 'again');
        expect(renderDictation(b)).toBe('hello there again');
    });

    it('rebase is a no-op when the field is untouched', () => {
        let b = applyDelta(createDictationBuffer('x'), 'a', 'y');
        b = markWritten(b, renderDictation(b));
        expect(rebase(b, 'x y')).toBe(b);
    });

    it('empty deltas change nothing', () => {
        const b = createDictationBuffer('x');
        expect(applyDelta(b, 'a', '')).toBe(b);
    });
});

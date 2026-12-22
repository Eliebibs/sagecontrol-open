import { describe, expect, it } from 'vitest';
import { splitCopyTokens } from './copyTokens';

const ids = (text: string) => splitCopyTokens(text).filter((p) => p.copy).map((p) => p.text);

describe('splitCopyTokens', () => {
    it('finds record ids inside a sentence and keeps the rest verbatim', () => {
        const text = 'orderId a0Bxy00000Ab1CdEFG · accountId 001ab000000c1deFGH · four question/answer pairs';
        expect(ids(text)).toEqual(['a0Bxy00000Ab1CdEFG', '001ab000000c1deFGH']);
        expect(splitCopyTokens(text).map((p) => p.text).join('')).toBe(text);
    });

    it('takes hashes, hyphenated ids and long numbers', () => {
        expect(ids('commit 0a1b2c3d, order ORD-10001-QA, ticket 4821337.')).toEqual(['0a1b2c3d', 'ORD-10001-QA', '4821337']);
    });

    it('leaves words, dates, versions, times and short numbers alone', () => {
        expect(ids('Shipped 2026-09-14 at 11:46:38 as version 1.1.4 with 24 sessions and Fable5')).toEqual([]);
    });
});

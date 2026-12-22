import { describe, expect, it } from 'vitest';
import { allAnswered, buildAnswers, parseQuestions, toggleSelection, type AskQuestion } from './answers';

const qs: AskQuestion[] = [
    { question: 'Which db?', header: 'DB', multiSelect: false, options: [{ label: 'pg' }, { label: 'sqlite' }] },
    { question: 'Which flags?', header: 'Flags', multiSelect: true, options: [{ label: 'a' }, { label: 'b' }, { label: 'c' }] },
];

describe('answers', () => {
    it('single select replaces, multi select toggles', () => {
        let s = toggleSelection(new Map(), 0, 0, false);
        s = toggleSelection(s, 0, 1, false);
        expect([...(s.get(0) ?? [])]).toEqual([1]);
        s = toggleSelection(s, 1, 0, true);
        s = toggleSelection(s, 1, 2, true);
        s = toggleSelection(s, 1, 0, true);
        expect([...(s.get(1) ?? [])]).toEqual([2]);
    });

    it('requires every question answered', () => {
        expect(allAnswered(qs, new Map([[0, new Set([0])]]))).toBe(false);
        expect(allAnswered(qs, new Map([[0, new Set([0])], [1, new Set([1])]]))).toBe(true);
        expect(allAnswered([], new Map())).toBe(false);
    });

    it('builds the payload sessionAllow expects', () => {
        const sel = new Map([[0, new Set([1])], [1, new Set([0, 2])]]);
        expect(buildAnswers(qs, sel)).toEqual({ 'Which db?': 'sqlite', 'Which flags?': 'a, c' });
    });

    it('parses defensively', () => {
        expect(parseQuestions(null)).toEqual([]);
        expect(parseQuestions({ questions: 'x' })).toEqual([]);
        expect(parseQuestions({ questions: qs })).toHaveLength(2);
    });

    it('typed text answers a question on its own and replaces a single-choice pick', () => {
        const texts = new Map([[0, '  mysql, actually  ']]);
        expect(allAnswered(qs, new Map(), texts)).toBe(false);
        expect(allAnswered(qs, new Map([[1, new Set([0])]]), texts)).toBe(true);
        const sel = new Map([[0, new Set([1])], [1, new Set([0])]]);
        expect(buildAnswers(qs, sel, new Map([[0, 'mysql, actually'], [1, 'and d']])))
            .toEqual({ 'Which db?': 'mysql, actually', 'Which flags?': 'a, and d' });
    });

    it('blank typed text counts as nothing', () => {
        expect(allAnswered(qs, new Map([[0, new Set([0])]]), new Map([[1, '   ']]))).toBe(false);
        expect(buildAnswers(qs, new Map([[0, new Set([0])]]), new Map([[0, ' ']]))).toEqual({ 'Which db?': 'pg' });
    });
});

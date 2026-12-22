import { describe, expect, it } from 'vitest';
import { parseSessionSummaries, sameSummaries, serializeSessionSummaries, summaryRowFacts, SESSION_SUMMARY_LIMIT, type SessionSummary } from './sessionSummaries';

const s = (id: string, over: Partial<SessionSummary> = {}): SessionSummary => ({
    id, name: `n-${id}`, path: '/p', homeDir: '/h', machineId: 'm', lastState: 'ready', activeAt: 1, ...over,
});

describe('session summaries', () => {
    it('round-trips', () => {
        const list = [s('a', { activeAt: 5 }), s('b', { lastState: 'needsYou', activeAt: 9 })];
        const back = parseSessionSummaries(serializeSessionSummaries(list));
        expect(back.a).toEqual(list[0]);
        expect(back.b.lastState).toBe('needsYou');
    });
    it('keeps the most recent SESSION_SUMMARY_LIMIT', () => {
        const many = Array.from({ length: SESSION_SUMMARY_LIMIT + 20 }, (_, i) => s(`s${i}`, { activeAt: i }));
        const back = Object.values(parseSessionSummaries(serializeSessionSummaries(many)));
        expect(back).toHaveLength(SESSION_SUMMARY_LIMIT);
        expect(back.some((x) => x.id === 's0')).toBe(false);
        expect(back.some((x) => x.id === `s${SESSION_SUMMARY_LIMIT + 19}`)).toBe(true);
    });
    it('tolerates corrupt, empty, and malformed entries', () => {
        expect(parseSessionSummaries(undefined)).toEqual({});
        expect(parseSessionSummaries('{nope')).toEqual({});
        expect(parseSessionSummaries('{"a":1}')).toEqual({});
        const mixed = JSON.stringify([s('ok'), { id: 'bad', name: 'x', lastState: 'bogus' }, null, 7]);
        expect(Object.keys(parseSessionSummaries(mixed))).toEqual(['ok']);
    });
    it('maps last state back to row facts', () => {
        expect(summaryRowFacts(s('a', { lastState: 'needsYou' })).attention).toBe('blocked');
        expect(summaryRowFacts(s('a', { lastState: 'readyUnread' })).attention).toBe('unread');
        expect(summaryRowFacts(s('a', { lastState: 'working' }))).toMatchObject({ active: true, thinking: true });
        expect(summaryRowFacts(s('a', { lastState: 'off' })).active).toBe(false);
    });
    it('detects an unchanged set so nothing is rewritten', () => {
        expect(sameSummaries([s('a'), s('b')], [s('b'), s('a')])).toBe(true);
        expect(sameSummaries([s('a')], [s('a', { name: 'renamed' })])).toBe(false);
        expect(sameSummaries([s('a')], [s('a'), s('b')])).toBe(false);
    });
});

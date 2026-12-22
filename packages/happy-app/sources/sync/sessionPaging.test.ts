import { describe, expect, it, vi } from 'vitest';

import { pageAllSessions, type SessionPage } from './sessionPaging';

function fakeServer(total: number, size: number) {
    const rows = Array.from({ length: total }, (_, i) => `s${i}`);
    return vi.fn(async (cursor: string | null): Promise<SessionPage<string>> => {
        const start = cursor ? Number(cursor) : 0;
        const slice = rows.slice(start, start + size);
        const next = start + size;
        const hasNext = next < rows.length;
        return { sessions: slice, nextCursor: hasNext ? String(next) : null, hasNext };
    });
}

describe('pageAllSessions', () => {
    it('returns everything across multiple pages, in order', async () => {
        const fetchPage = fakeServer(450, 200);

        const { sessions, truncated } = await pageAllSessions(fetchPage);

        expect(sessions).toHaveLength(450);
        expect(sessions[0]).toBe('s0');
        expect(sessions[449]).toBe('s449');
        expect(truncated).toBe(false);
        expect(fetchPage).toHaveBeenCalledTimes(3);
    });

    it('makes exactly one request when everything fits on one page', async () => {
        const fetchPage = fakeServer(12, 200);

        const { sessions, truncated } = await pageAllSessions(fetchPage);

        expect(sessions).toHaveLength(12);
        expect(truncated).toBe(false);
        expect(fetchPage).toHaveBeenCalledTimes(1);
    });

    it('handles an empty account', async () => {
        const fetchPage = fakeServer(0, 200);
        const { sessions } = await pageAllSessions(fetchPage);
        expect(sessions).toEqual([]);
    });

    it('stops at the page cap and says it truncated', async () => {
        const fetchPage = fakeServer(10_000, 10);

        const { sessions, truncated } = await pageAllSessions(fetchPage, { maxPages: 3 });

        expect(sessions).toHaveLength(30);
        expect(truncated).toBe(true);
        expect(fetchPage).toHaveBeenCalledTimes(3);
    });

    it('stops when the server claims hasNext but gives no cursor', async () => {
        const fetchPage = vi.fn(async (): Promise<SessionPage<string>> => ({
            sessions: ['a'],
            nextCursor: null,
            hasNext: true,
        }));

        const { sessions, truncated } = await pageAllSessions(fetchPage);

        expect(sessions).toEqual(['a']);
        expect(truncated).toBe(false);
        expect(fetchPage).toHaveBeenCalledTimes(1);
    });

    it('stops when the server repeats a cursor, instead of looping to the cap', async () => {
        const fetchPage = vi.fn(async (): Promise<SessionPage<string>> => ({
            sessions: ['dup'],
            nextCursor: 'stuck',
            hasNext: true,
        }));

        const { sessions } = await pageAllSessions(fetchPage, { maxPages: 25 });

        expect(fetchPage).toHaveBeenCalledTimes(2);
        expect(sessions).toEqual(['dup', 'dup']);
    });

    it('propagates a fetch failure to the caller', async () => {
        const fetchPage = vi.fn(async () => { throw new Error('network down'); });
        await expect(pageAllSessions(fetchPage as any)).rejects.toThrow('network down');
    });
});

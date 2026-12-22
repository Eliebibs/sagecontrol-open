import { describe, expect, it, vi } from 'vitest';
import { summarizeHistoryBatch } from './summary-batch';

describe('parallel history compaction', () => {
    it('caps concurrency and preserves order when responses finish out of order', async () => {
        const resolve: Array<(value: string) => void> = [];
        const summarize = vi.fn(() => new Promise<string>((done) => resolve.push(done)));
        const pending = summarizeHistoryBatch({ chunks: ['one', 'two', 'three', 'four'], identity: 'mission', summarize });
        expect(summarize).toHaveBeenCalledTimes(3);
        resolve[2]('{"summary":"third"}');
        await vi.waitFor(() => expect(summarize).toHaveBeenCalledTimes(4));
        resolve[3]('{"summary":"fourth"}');
        resolve[1]('{"summary":"second"}');
        resolve[0]('{"summary":"first"}');
        const result = await pending;
        expect(result).toBe('Chronological segment 1:\nfirst\n\nChronological segment 2:\nsecond\n\nChronological segment 3:\nthird\n\nChronological segment 4:\nfourth');
    });

    it('drains active calls and stops scheduling after invalid output', async () => {
        const resolve: Array<(value: string) => void> = [];
        const summarize = vi.fn(() => new Promise<string>((done) => resolve.push(done)));
        const pending = summarizeHistoryBatch({ chunks: ['one', 'two', 'three', 'never'], identity: 'mission', summarize });
        let settled = false;
        const checked = expect(pending.finally(() => { settled = true; })).rejects.toThrow();
        resolve[0]('answering old user instead of JSON');
        await Promise.resolve();
        expect(settled).toBe(false);
        resolve[1]('{"summary":"second"}');
        resolve[2]('{"summary":"third"}');
        await checked;
        expect(summarize).toHaveBeenCalledTimes(3);
    });
});

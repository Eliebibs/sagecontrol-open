import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { historyReader } from './history';
vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('@/api/encryption', () => ({ decodeBase64: (x: string) => x, decrypt: (_k: unknown, _v: unknown, x: string) => JSON.parse(x) }));
const encryption = { encryptionKey: new Uint8Array(32), encryptionVariant: 'dataKey' as const };
const row = (seq: number) => ({ seq, content: { t: 'encrypted', c: JSON.stringify({ role: 'assistant', tool: { result: `evidence-${seq}` } }) } });
beforeEach(() => vi.clearAllMocks());
describe('durable history reader', () => {
    it('walks all pages beyond the UI-loaded tail', async () => {
        vi.mocked(axios.get).mockResolvedValueOnce({ data: { messages: [row(1), row(2)], hasMore: true } })
            .mockResolvedValueOnce({ data: { messages: [row(3)], hasMore: false } });
        const events = await historyReader('token', 'session', encryption).read();
        expect(events.map((event) => event.seq)).toEqual([1, 2, 3]);
        expect(events[0].body).toEqual({ role: 'assistant', tool: { result: 'evidence-1' } });
        expect(vi.mocked(axios.get).mock.calls[1][1]?.params.after_seq).toBe(2);
    });
    it('rejects stalled or unreadable history instead of silently omitting it', async () => {
        vi.mocked(axios.get).mockResolvedValueOnce({ data: { messages: [], hasMore: true } });
        await expect(historyReader('token', 'session', encryption).read()).rejects.toThrow('Incomplete');
        vi.mocked(axios.get).mockResolvedValueOnce({ data: { messages: [{ seq: 1, content: { t: 'plain' } }], hasMore: false } });
        await expect(historyReader('token', 'session', encryption).read()).rejects.toThrow('Unsupported');
    });
});

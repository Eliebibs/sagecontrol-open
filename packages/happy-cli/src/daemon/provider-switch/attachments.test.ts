import { beforeEach, describe, expect, it, vi } from 'vitest';
import { materializeHistoryAttachments } from './attachments';
const mock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), decrypt: vi.fn(), cache: vi.fn() }));
vi.mock('axios', () => ({ default: { get: mock.get, post: mock.post } }));
vi.mock('@/api/encryption', () => ({ decryptBlob: mock.decrypt }));
vi.mock('@/utils/deriveKey', () => ({ deriveKey: async () => new Uint8Array(32) }));
vi.mock('@/utils/attachmentCache', () => ({ cacheAttachments: mock.cache }));
vi.mock('@/configuration', () => ({ configuration: { serverUrl: 'http://localhost:3005' } }));
vi.mock('@/api/types', () => ({ FileEventMessageSchema: { safeParse: (body: unknown) => ({ success: true, data: body }) } }));
const event = { seq: 1, body: { content: { data: { ev: { ref: 'blob', name: 'test.txt', mimeType: 'text/plain' } } } } };
const options = { events: [event], sessionId: 'chat', token: 'test-token', encryption: { encryptionKey: new Uint8Array(32), encryptionVariant: 'dataKey' as const } };
beforeEach(() => {
    vi.clearAllMocks();
    mock.post.mockResolvedValue({ data: { downloadUrl: 'http://localhost:3005/blob' } });
    mock.get.mockResolvedValue({ data: new Uint8Array([1, 2, 3]) });
    mock.decrypt.mockReturnValue(new Uint8Array([4, 5, 6]));
    mock.cache.mockResolvedValue({ cached: [{ path: '/private/test.txt' }], failed: 0 });
});
describe('historical attachment recovery', () => {
    it('decrypts each unique attachment and links its local path to every history event', async () => {
        const result = await materializeHistoryAttachments({ ...options, events: [event, { ...event, seq: 2 }] });
        expect(result).toContain('/private/test.txt');
        expect(result).toContain('"eventSeq":2');
        expect(mock.get).toHaveBeenCalledOnce();
        expect(mock.cache).toHaveBeenCalledWith([{ name: 'test.txt', mimeType: 'text/plain', data: new Uint8Array([4, 5, 6]) }], { sessionId: 'chat' });
    });
    it('never sends relay credentials to an external signed download URL', async () => {
        mock.post.mockResolvedValue({ data: { downloadUrl: 'https://storage.example/blob?signature=value' } });
        await materializeHistoryAttachments(options);
        expect(mock.get.mock.calls[0][1].headers).toEqual({});
    });
    it('fails the handoff when an attachment cannot be decrypted or cached', async () => {
        mock.decrypt.mockReturnValueOnce(null);
        await expect(materializeHistoryAttachments(options)).rejects.toThrow('decrypted');
        mock.cache.mockResolvedValueOnce({ cached: [], failed: 1 });
        await expect(materializeHistoryAttachments(options)).rejects.toThrow('saved');
    });
});

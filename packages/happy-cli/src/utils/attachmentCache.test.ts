import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { cacheAttachments, describeCachedAttachments, resolveAttachmentCacheDir } from './attachmentCache';
import { logger } from '@/ui/logger';

vi.mock('@/ui/logger', () => ({
    logger: { debug: vi.fn() },
}));

const makeTempDir = () => mkdtemp(join(tmpdir(), 'attachment-cache-test-'));

const attachment = (name: string, body = 'hello') => ({
    data: new TextEncoder().encode(body),
    mimeType: 'application/pdf',
    name,
});

beforeEach(() => {
    vi.mocked(logger.debug).mockClear();
});

describe('cacheAttachments', () => {
    it('writes the bytes and reports a readable path', async () => {
        const cacheRootDir = await makeTempDir();
        const { cached, failed } = await cacheAttachments([attachment('report.pdf', 'PDF BODY')], {
            cacheRootDir,
            sessionId: 'session-1',
        });

        expect(failed).toBe(0);
        expect(cached).toHaveLength(1);
        expect(cached[0].name).toBe('report.pdf');
        expect(cached[0].size).toBe(8);
        expect(cached[0].path.endsWith('report_pdf')).toBe(true);
        expect(new TextDecoder().decode(await readFile(cached[0].path))).toBe('PDF BODY');
    });

    it('keeps the cache private', async () => {
        if (process.platform === 'win32') return;
        const cacheRootDir = await makeTempDir();
        const { cached } = await cacheAttachments([attachment('a.pdf')], {
            cacheRootDir,
            sessionId: 'session-perms',
        });

        expect((await stat(join(cacheRootDir, 'session-perms'))).mode & 0o777).toBe(0o700);
        expect((await stat(cached[0].path)).mode & 0o777).toBe(0o600);
    });

    it('does not collide when the same filename is attached twice', async () => {
        const cacheRootDir = await makeTempDir();
        const { cached } = await cacheAttachments(
            [attachment('notes.txt', 'first'), attachment('notes.txt', 'second')],
            { cacheRootDir, sessionId: 'session-dupe' },
        );

        expect(cached[0].path).not.toBe(cached[1].path);
        expect(new TextDecoder().decode(await readFile(cached[0].path))).toBe('first');
        expect(new TextDecoder().decode(await readFile(cached[1].path))).toBe('second');
    });

    it('counts a failed write instead of pretending it landed', async () => {
        const cacheRootDir = await makeTempDir();
        const occupied = join(cacheRootDir, 'not-a-directory');
        await writeFile(occupied, 'occupied');

        const { cached, failed } = await cacheAttachments([attachment('x.pdf')], {
            cacheRootDir: occupied,
            sessionId: 'session-fail',
        });

        expect(cached).toEqual([]);
        expect(failed).toBe(1);
    });

    it('never logs an attachment name — it can be a presigned URL', async () => {
        const cacheRootDir = await makeTempDir();
        const occupied = join(cacheRootDir, 'not-a-directory');
        await writeFile(occupied, 'occupied');
        const sensitiveName = 'https://upload.example.test/presigned?token=secret';

        await cacheAttachments([attachment(sensitiveName)], {
            cacheRootDir: occupied,
            sessionId: 'session-secret',
        });

        const logged = JSON.stringify(vi.mocked(logger.debug).mock.calls);
        expect(logged).not.toContain(sensitiveName);
        expect(logged).not.toContain(occupied);
    });

    it('does nothing for an empty batch', async () => {
        const result = await cacheAttachments([], { sessionId: 'session-empty' });
        expect(result).toEqual({ cached: [], failed: 0 });
    });
});

describe('resolveAttachmentCacheDir', () => {
    it('cannot be escaped by a traversal-shaped session id', async () => {
        const cacheRootDir = await makeTempDir();
        const dir = resolveAttachmentCacheDir({ cacheRootDir, sessionId: '../../etc' });
        expect(dir.startsWith(cacheRootDir)).toBe(true);
    });

    it('falls back for an empty session id', async () => {
        const cacheRootDir = await makeTempDir();
        const dir = resolveAttachmentCacheDir({ cacheRootDir, sessionId: '   ' });
        expect(dir).toBe(join(cacheRootDir, 'unknown'));
    });
});

describe('describeCachedAttachments', () => {
    it('says nothing when there is nothing to say', () => {
        expect(describeCachedAttachments([])).toBe('');
    });

    it('names each file and where it is', () => {
        const text = describeCachedAttachments([
            { name: 'a.pdf', path: '/tmp/x/a.pdf', size: 1 },
            { name: 'b.csv', path: '/tmp/x/b.csv', size: 2 },
        ]);
        expect(text).toContain('attached 2 files');
        expect(text).toContain('- a.pdf → /tmp/x/a.pdf');
        expect(text).toContain('- b.csv → /tmp/x/b.csv');
    });

    it('uses the singular for one file', () => {
        const text = describeCachedAttachments([{ name: 'a.pdf', path: '/tmp/x/a.pdf', size: 1 }]);
        expect(text).toContain('attached a file');
    });
});

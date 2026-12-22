import { describe, it, expect } from 'vitest';
import {
    admitAttachments,
    MAX_ATTACHMENTS_PER_MESSAGE,
    MAX_ATTACHMENT_BYTES,
} from './attachmentLimits';
import { formatBytes } from '@/utils/formatBytes';

const file = (name: string, size = 1024) => ({ name, size });

describe('admitAttachments', () => {
    it('accepts an ordinary batch', () => {
        const { accepted, rejected } = admitAttachments([file('a.png'), file('b.pdf')], 0);
        expect(accepted.map(a => a.name)).toEqual(['a.png', 'b.pdf']);
        expect(rejected).toEqual([]);
    });

    it('names the oversized file instead of skipping it silently', () => {
        const { accepted, rejected } = admitAttachments(
            [file('small.png'), file('huge.mov', MAX_ATTACHMENT_BYTES + 1)],
            0,
        );
        expect(accepted.map(a => a.name)).toEqual(['small.png']);
        expect(rejected).toEqual([{ name: 'huge.mov', reason: 'too-large' }]);
    });

    it('allows a file exactly at the limit', () => {
        const { accepted, rejected } = admitAttachments([file('edge.bin', MAX_ATTACHMENT_BYTES)], 0);
        expect(accepted).toHaveLength(1);
        expect(rejected).toEqual([]);
    });

    it('treats an unknown size (0) as allowed — the server has the final say', () => {
        const { accepted } = admitAttachments([file('unsized.txt', 0)], 0);
        expect(accepted).toHaveLength(1);
    });

    it('rejects the overflow rather than truncating it away', () => {
        const batch = Array.from({ length: 5 }, (_, i) => file(`f${i}.txt`));
        const { accepted, rejected } = admitAttachments(batch, MAX_ATTACHMENTS_PER_MESSAGE - 2);
        expect(accepted.map(a => a.name)).toEqual(['f0.txt', 'f1.txt']);
        expect(rejected).toEqual([
            { name: 'f2.txt', reason: 'limit-reached' },
            { name: 'f3.txt', reason: 'limit-reached' },
            { name: 'f4.txt', reason: 'limit-reached' },
        ]);
    });

    it('rejects everything once the message is already full', () => {
        const { accepted, rejected } = admitAttachments([file('x.png')], MAX_ATTACHMENTS_PER_MESSAGE);
        expect(accepted).toEqual([]);
        expect(rejected).toEqual([{ name: 'x.png', reason: 'limit-reached' }]);
    });

    it('does not let an oversized file consume a slot', () => {
        const { accepted } = admitAttachments(
            [file('huge.mov', MAX_ATTACHMENT_BYTES + 1), file('a.txt'), file('b.txt')],
            MAX_ATTACHMENTS_PER_MESSAGE - 2,
        );
        expect(accepted.map(a => a.name)).toEqual(['a.txt', 'b.txt']);
    });
});

describe('formatBytes', () => {
    it('omits a size it does not know', () => {
        expect(formatBytes(0)).toBeNull();
        expect(formatBytes(-1)).toBeNull();
        expect(formatBytes(NaN)).toBeNull();
    });

    it('scales through the units', () => {
        expect(formatBytes(512)).toBe('512 B');
        expect(formatBytes(1024)).toBe('1 KB');
        expect(formatBytes(1536)).toBe('1.5 KB');
        expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
        expect(formatBytes(1024 * 1024 * 1024)).toBe('1 GB');
    });

    it('drops the decimal once the number is big enough not to need it', () => {
        expect(formatBytes(120 * 1024)).toBe('120 KB');
    });
});

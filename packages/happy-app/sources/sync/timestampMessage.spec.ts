import { describe, expect, it } from 'vitest';

import { stampOutgoingMessage, timestampBlock } from './timestampMessage';

describe('stampOutgoingMessage', () => {
    it('appends the stamp after a blank line, preserving the typed text', () => {
        const now = new Date('2026-09-01T13:45:00Z');
        const out = stampOutgoingMessage('ship the fix', now);
        expect(out).toBe('ship the fix\n\n[Current date/time: Tue, Sep 1, 2026, 9:45 AM EDT · 13:45 UTC]');
    });

    it('uses EST when Eastern is off daylight time', () => {
        const now = new Date('2026-01-15T13:45:00Z');
        expect(timestampBlock(now)).toBe('[Current date/time: Thu, Jan 15, 2026, 8:45 AM EST · 13:45 UTC]');
    });

    it('leaves empty and whitespace-only text byte-for-byte unchanged', () => {
        expect(stampOutgoingMessage('', new Date('2026-09-01T13:45:00Z'))).toBe('');
        expect(stampOutgoingMessage('   ', new Date('2026-09-01T13:45:00Z'))).toBe('   ');
    });

    it('stamps multi-line messages at the very end', () => {
        const now = new Date('2026-09-01T13:45:00Z');
        const out = stampOutgoingMessage('line one\nline two', now);
        expect(out.startsWith('line one\nline two\n\n[Current date/time:')).toBe(true);
        expect(out.endsWith('UTC]')).toBe(true);
    });
});

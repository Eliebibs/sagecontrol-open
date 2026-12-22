import { describe, expect, it } from 'vitest';

import { QUICK_SENDS } from './quickSends';

describe('QUICK_SENDS', () => {
    it('labels and sends TLDR without extra instructions', () => {
        const tldr = QUICK_SENDS.find((q) => q.key === 'tldr');
        expect(tldr).toBeDefined();
        expect(tldr!.label).toBe('TLDR');
        expect(tldr!.text).toBe('TLDR');
    });

    it('has unique keys', () => {
        const keys = QUICK_SENDS.map((q) => q.key);
        expect(new Set(keys).size).toBe(keys.length);
    });
});

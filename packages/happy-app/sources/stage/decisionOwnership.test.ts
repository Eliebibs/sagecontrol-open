import { describe, expect, it } from 'vitest';
import { hasDecisionOwner, registerDecisionOwner } from './decisionOwnership';

describe('decisionOwnership', () => {
    it('is ref-counted per session', () => {
        expect(hasDecisionOwner('s1')).toBe(false);
        const a = registerDecisionOwner('s1');
        const b = registerDecisionOwner('s1');
        expect(hasDecisionOwner('s1')).toBe(true);
        a();
        expect(hasDecisionOwner('s1')).toBe(true);
        b();
        expect(hasDecisionOwner('s1')).toBe(false);
    });

    it('does not leak across sessions', () => {
        const off = registerDecisionOwner('s2');
        expect(hasDecisionOwner('s3')).toBe(false);
        off();
    });
});

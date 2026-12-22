import { describe, expect, it } from 'vitest';
import { isTypingTarget } from './typing-target';

describe('keyboard typing ownership', () => {
    it('reserves numeric typing for the shared remote page', () => {
        const canvas = { tagName: 'CANVAS', closest: (selector: string) => selector === '[data-remote-browser]' ? {} : null };
        expect(isTypingTarget(canvas as unknown as EventTarget)).toBe(true);
    });

    it('reserves local fields but keeps workspace shortcuts elsewhere', () => {
        expect(isTypingTarget({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
        expect(isTypingTarget({ tagName: 'DIV' } as unknown as EventTarget)).toBe(false);
        expect(isTypingTarget(null)).toBe(false);
    });
});

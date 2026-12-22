import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('@/orbit/haptics', () => ({ haptic: vi.fn() }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));

import { plainTextOfSelection } from './copyText';

describe('plainTextOfSelection', () => {
    it('keeps the text and paragraph breaks, drops layout padding', () => {
        expect(plainTextOfSelection('Order 4821\n\n\n\nShips Monday\n\n')).toBe('Order 4821\n\nShips Monday');
    });

    it('turns non-breaking spaces into plain ones', () => {
        expect(plainTextOfSelection('id: abc')).toBe('id: abc');
    });

    it('is empty for a whitespace-only selection', () => {
        expect(plainTextOfSelection(' \n ')).toBe('');
    });
});

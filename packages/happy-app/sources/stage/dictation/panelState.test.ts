import { describe, expect, it } from 'vitest';
import { PANEL_DESKTOP, panelHeight, panelPhase } from './panelState';

describe('panelPhase', () => {
    it('follows dictation state', () => {
        expect(panelPhase('idle', null)).toBe('hidden');
        expect(panelPhase('connecting', null)).toBe('connecting');
        expect(panelPhase('listening', null)).toBe('listening');
    });
    it('a failure wins and holds the panel after the session went idle', () => {
        expect(panelPhase('idle', 'Your Mac is offline.')).toBe('failed');
        expect(panelPhase('listening', 'connection dropped')).toBe('failed');
    });
});

describe('panelHeight', () => {
    it('phone matches the keyboard with a 260 floor; desktop is 120', () => {
        expect(panelHeight(true, 336)).toBe(336);
        expect(panelHeight(true, 0)).toBe(260);
        expect(panelHeight(true, 200)).toBe(260);
        expect(panelHeight(false, 336)).toBe(PANEL_DESKTOP);
    });
});

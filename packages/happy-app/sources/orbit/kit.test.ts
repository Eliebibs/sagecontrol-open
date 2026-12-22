import { describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
vi.mock('expo-haptics', () => ({
    selectionAsync: () => { calls.push('selection'); },
    notificationAsync: (t: string) => { calls.push(`notification:${t}`); },
    impactAsync: (s: string) => { calls.push(`impact:${s}`); },
    NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
    ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy', Rigid: 'rigid', Soft: 'soft' },
}));

import { statusLabel, type StatusState } from './status';
import { orbitIconMap } from './icons';
import { haptic, hapticKinds } from './haptics';

describe('statusLabel', () => {
    it('maps every state to its word', () => {
        const expected: Record<StatusState, string> = {
            needsYou: 'Needs you', working: 'Working', ready: 'Ready', readyUnread: 'Ready', off: 'Asleep',
        };
        for (const [state, word] of Object.entries(expected)) {
            expect(statusLabel(state as StatusState)).toBe(word);
        }
    });
});

describe('orbitIconMap', () => {
    const allowlist = new Set<string>([]);
    const values = Object.values(orbitIconMap) as string[];
    it('has no duplicate glyphs', () => {
        expect(new Set(values).size).toBe(values.length);
    });
    it('uses only outline glyphs', () => {
        for (const v of values) {
            expect(v.endsWith('-outline') || allowlist.has(v), v).toBe(true);
        }
    });
});

describe('haptic grammar', () => {
    const expected: Record<string, string> = {
        selection: 'selection',
        confirm: 'notification:success',
        refuse: 'notification:warning',
        arrive: 'impact:rigid',
        threshold: 'impact:light',
        menu: 'impact:medium',
    };
    it('is total over HapticKind', () => {
        expect([...hapticKinds].sort()).toEqual(Object.keys(expected).sort());
        for (const kind of hapticKinds) {
            calls.length = 0;
            haptic(kind);
            expect(calls).toEqual([expected[kind]]);
        }
    });
});

import { describe, expect, it } from 'vitest';
import { contextFraction, modeChipLabel, modelShortLabel, permissionShortLabel, showContextRing } from './modeChipLabel';

const short = { default: 'Ask', plan: 'Plan', acceptEdits: 'Edits' };

describe('modeChipLabel', () => {
    it('joins model and permission with a middle dot', () => {
        expect(modeChipLabel({ modelName: 'Opus 5.5', permissionKey: 'default', permissionName: 'Default', shortNames: short, defaultModelLabel: 'Default' }))
            .toBe('Opus 5.5 · Ask');
    });

    it('falls back to the mode name for keys without a short word', () => {
        expect(permissionShortLabel('weird', ' Custom ', short)).toBe('Custom');
        expect(permissionShortLabel(null, null, short)).toBe('');
    });

    it('renames the unnamed default model', () => {
        expect(modelShortLabel('Default model', 'Default')).toBe('Default');
        expect(modelShortLabel(null, 'Default')).toBe('Default');
        expect(modelShortLabel('Sonnet 4.6', 'Default')).toBe('Sonnet 4.6');
    });

    it('omits an unknown permission', () => {
        expect(modeChipLabel({ modelName: 'Opus 5.5', permissionKey: null, permissionName: null, shortNames: short, defaultModelLabel: 'Default' }))
            .toBe('Opus 5.5');
    });
});

describe('context ring', () => {
    it('shows only above 80 percent', () => {
        expect(contextFraction(undefined, 1000)).toBe(0);
        expect(showContextRing(800, 1000)).toBe(false);
        expect(showContextRing(801, 1000)).toBe(true);
        expect(showContextRing(5000, 1000)).toBe(true);
        expect(showContextRing(900, undefined)).toBe(false);
    });
});

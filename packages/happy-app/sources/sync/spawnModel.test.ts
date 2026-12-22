import { describe, expect, it } from 'vitest';
import { resolveSpawnModelMode } from './spawnModel';

describe('resolveSpawnModelMode', () => {
    it('keeps an explicit pick', () => {
        expect(resolveSpawnModelMode('sonnet', 'claude', {})).toBe('sonnet');
    });
    it('falls back to the code default for claude (what the chip shows)', () => {
        expect(resolveSpawnModelMode(undefined, 'claude', {})).toBe('claude-fable-5-2[1m]');
        expect(resolveSpawnModelMode(undefined, undefined, {})).toBe('claude-fable-5-2[1m]');
    });
    it('prefers the user override over the code default', () => {
        expect(resolveSpawnModelMode(undefined, 'claude', { claude: { modelMode: 'claude-opus-5-5[1m]' } })).toBe('claude-opus-5-5[1m]');
    });
    it('does not pin when the default is "default"', () => {
        expect(resolveSpawnModelMode(undefined, 'openclaw', {})).toBeUndefined();
        expect(resolveSpawnModelMode('default', 'claude', {})).toBeUndefined();
    });
});

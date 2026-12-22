import { describe, expect, it } from 'vitest';
import { deriveHydration } from './hydrationPhase';

describe('deriveHydration', () => {
    it('is live once the first fetch landed, regardless of persisted agents', () => {
        expect(deriveHydration({ isDataReady: true, hasPersistedAgents: false })).toBe('live');
        expect(deriveHydration({ isDataReady: true, hasPersistedAgents: true })).toBe('live');
    });
    it('is cached with persisted agents before the first fetch', () => {
        expect(deriveHydration({ isDataReady: false, hasPersistedAgents: true })).toBe('cached');
    });
    it('is cold with nothing persisted and no fetch', () => {
        expect(deriveHydration({ isDataReady: false, hasPersistedAgents: false })).toBe('cold');
    });
});

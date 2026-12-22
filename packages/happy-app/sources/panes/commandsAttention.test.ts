import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ router: { navigate: () => {}, push: () => {} } }));
vi.mock('@/modal', () => ({ Modal: { alert: vi.fn(), confirm: vi.fn(async () => true), prompt: vi.fn() } }));
vi.mock('@/sync/ops', () => ({
    machineSpawnNewSession: async () => ({ type: 'success' }),
    sessionKill: async () => ({}),
    wikiListRPC: vi.fn(), wikiReadRPC: vi.fn(), wikiSearchRPC: vi.fn(),
}));
vi.mock('@/sync/sync', () => ({ sync: { sendMessage: async () => {}, refreshSessions: async () => {} } }));
vi.mock('@/sync/storage', () => ({ storage: { getState: () => ({ sessions: {}, unreadSessionIds: new Set() }) } }));
vi.mock('@/panes/panePersistence', () => ({
    loadPaneLayout: () => null, savePaneLayout: () => {}, hasRunOnce: () => true, markRunOnce: () => {},
}));

import { aggregateAttention, attentionOf } from './commands';

describe('attentionOf — red beats green', () => {
    it('blocked outranks unread', () => {
        expect(attentionOf('waiting-for-you', true)).toBe('blocked');
        expect(attentionOf('waiting-for-you', false)).toBe('blocked');
    });
    it('unread when finished-and-unseen but not blocked', () => {
        expect(attentionOf('idle', true)).toBe('unread');
        expect(attentionOf('working', true)).toBe('unread');
    });
    it('none when neither', () => {
        expect(attentionOf('working', false)).toBe('none');
        expect(attentionOf('offline', false)).toBe('none');
    });
});

describe('aggregateAttention — a tab rolls up its children', () => {
    it('is blocked if any child is blocked, regardless of unread siblings', () => {
        expect(aggregateAttention(['none', 'unread', 'blocked'])).toBe('blocked');
    });
    it('is unread if any child is unread and none are blocked', () => {
        expect(aggregateAttention(['none', 'unread', 'none'])).toBe('unread');
    });
    it('is none when every child is none (or there are no children)', () => {
        expect(aggregateAttention(['none', 'none'])).toBe('none');
        expect(aggregateAttention([])).toBe('none');
    });
});

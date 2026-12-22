import { describe, expect, it, vi, beforeEach } from 'vitest';

const { storageUnsubs, storageMock } = vi.hoisted(() => {
    const storageUnsubs: Array<ReturnType<typeof vi.fn>> = [];
    const storageMock = {
        getState: () => ({
            realtimeMode: 'idle' as const,
            sessions: {} as Record<string, unknown>,
            sessionMessages: {} as Record<string, unknown>,
            unreadSessionIds: new Set<string>(),
            getActiveSessions: () => [],
        }),
        subscribe: vi.fn((_fn: unknown) => {
            const unsub = vi.fn();
            storageUnsubs.push(unsub);
            return unsub;
        }),
    };
    return { storageUnsubs, storageMock };
});

vi.mock('@/sync/storage', () => ({ storage: storageMock }));
vi.mock('@/panes/panesStore', () => ({ usePanesStore: { subscribe: () => () => {} } }));
vi.mock('@/loops/loopsStore', () => ({ loopsStore: { subscribe: () => () => {} } }));
vi.mock('../RealtimeSession', () => ({
    getCurrentRealtimeSessionId: () => null,
    getVoiceSession: () => null,
    isVoiceSessionStarted: () => false,
    setCurrentRealtimeSessionId: () => {},
}));
vi.mock('./contextFormatters', () => ({
    formatNewMessages: () => '',
    formatPermissionRequest: () => '',
    formatReadyEvent: () => '',
    formatSessionFocus: () => '',
    formatSessionFull: () => '',
    formatSessionOffline: () => '',
    formatSessionOnline: () => '',
}));
vi.mock('./workspaceVoiceSync', () => ({
    diffWorkspace: () => [],
    focusTargetFrom: () => null,
    snapshotWorkspace: () => ({}),
}));
vi.mock('../voiceConfig', () => ({
    VOICE_CONFIG: {
        ENABLE_DEBUG_LOGGING: false,
        DISABLE_SESSION_STATUS: false,
        DISABLE_SESSION_FOCUS: false,
        DISABLE_PERMISSION_REQUESTS: false,
        DISABLE_MESSAGES: false,
        DISABLE_READY_EVENTS: false,
    },
}));

import { voiceHooks } from './voiceHooks';

describe('voiceHooks mode-subscription lifecycle', () => {
    beforeEach(() => {
        voiceHooks.onVoiceStopped();
        storageUnsubs.length = 0;
        storageMock.subscribe.mockClear();
    });

    it('attaches the mode subscription on voice start', () => {
        voiceHooks.onVoiceStarted('s1');
        expect(storageMock.subscribe).toHaveBeenCalled();
        expect(storageUnsubs.length).toBeGreaterThan(0);
        expect(storageUnsubs[0]).not.toHaveBeenCalled();
    });

    it('tears down the mode subscription on voice stop (no leak)', () => {
        voiceHooks.onVoiceStarted('s1');
        const modeUnsub = storageUnsubs[0];
        voiceHooks.onVoiceStopped();
        expect(modeUnsub).toHaveBeenCalledTimes(1);
        for (const unsub of storageUnsubs) {
            expect(unsub).toHaveBeenCalled();
        }
    });

    it('re-attaches a fresh subscription after a stop/start cycle', () => {
        voiceHooks.onVoiceStarted('s1');
        voiceHooks.onVoiceStopped();
        storageUnsubs.length = 0;
        storageMock.subscribe.mockClear();

        voiceHooks.onVoiceStarted('s2');
        expect(storageMock.subscribe).toHaveBeenCalled();
        expect(storageUnsubs[0]).not.toHaveBeenCalled();
    });

    it('is idempotent — a second stop does not throw', () => {
        voiceHooks.onVoiceStarted('s1');
        voiceHooks.onVoiceStopped();
        expect(() => voiceHooks.onVoiceStopped()).not.toThrow();
    });
});

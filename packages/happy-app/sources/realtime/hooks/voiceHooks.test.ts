import { beforeEach, describe, expect, it, vi } from 'vitest';

const rt = vi.hoisted(() => ({
    started: true,
    current: null as string | null,
    sends: [] as string[],
    texts: [] as string[],
}));

const h = vi.hoisted(() => ({ sessions: {} as Record<string, any> }));

vi.mock('../RealtimeSession', () => ({
    isVoiceSessionStarted: () => rt.started,
    getVoiceSession: () => ({
        sendContextualUpdate: (u: string) => rt.sends.push(u),
        sendTextMessage: (u: string) => rt.texts.push(u),
    }),
    getCurrentRealtimeSessionId: () => rt.current,
    setCurrentRealtimeSessionId: (id: string) => { rt.current = id; },
}));

vi.mock('@/sync/storage', () => ({
    storage: {
        getState: () => ({
            sessions: h.sessions,
            sessionMessages: {},
            realtimeMode: 'idle',
            unreadSessionIds: new Set<string>(),
            getActiveSessions: () => Object.values(h.sessions),
        }),
        subscribe: () => () => {},
    },
}));

vi.mock('@/panes/panePersistence', () => ({
    loadPaneLayout: () => null,
    savePaneLayout: () => {},
    hasRunOnce: () => true,
    markRunOnce: () => {},
}));

vi.mock('@/modal', () => ({ Modal: { alert: vi.fn(), confirm: vi.fn(async () => true), prompt: vi.fn() } }));

vi.mock('@/sync/ops', () => ({
    sessionKill: async () => ({ success: true }),
    machineSpawnNewSession: async () => ({ type: 'success', sessionId: 'x' }),
    wikiListRPC: vi.fn(), wikiReadRPC: vi.fn(), wikiSearchRPC: vi.fn(),
}));

vi.mock('@/sync/sync', () => ({
    sync: { sendMessage: async () => {}, refreshSessions: async () => {}, onSessionVisible: () => {} },
}));

vi.mock('expo-router', () => ({
    router: { navigate: () => {}, push: () => {} },
    useRouter: () => ({}),
    usePathname: () => null,
}));

import { voiceHooks } from './voiceHooks';
import { usePanesStore } from '@/panes/panesStore';

beforeEach(() => {
    usePanesStore.getState().reset();
    rt.sends.length = 0;
    rt.texts.length = 0;
    rt.current = null;
    rt.started = true;
    h.sessions = {};
});

describe('voiceHooks workspace push', () => {
    it('pushes a diff line and a focus hint when a tab is opened', () => {
        vi.useFakeTimers();
        try {
            h.sessions = { s1: { id: 's1', metadata: { summary: { text: 'fix auth' }, path: '/x' }, active: true } };
            usePanesStore.getState().syncRouteSession('s1');
            voiceHooks.onVoiceStarted('s1');
            rt.sends.length = 0;

            usePanesStore.getState().newTab('s2');
            vi.advanceTimersByTime(500);

            const joined = rt.sends.join(' | ');
            expect(joined).toMatch(/Tab 2 .* added/);
            expect(joined).toMatch(/looking at tab 2/);
            expect(rt.current).toBe('s2');

            voiceHooks.onVoiceStopped();
        } finally {
            vi.useRealTimers();
        }
    });

    it('stops pushing once the voice session is stopped', () => {
        vi.useFakeTimers();
        try {
            h.sessions = { s1: { id: 's1', metadata: { summary: { text: 'a' } }, active: true } };
            usePanesStore.getState().syncRouteSession('s1');
            voiceHooks.onVoiceStarted('s1');
            voiceHooks.onVoiceStopped();
            rt.sends.length = 0;

            usePanesStore.getState().newTab('s2');
            vi.advanceTimersByTime(500);

            expect(rt.sends).toEqual([]);
        } finally {
            vi.useRealTimers();
        }
    });
});

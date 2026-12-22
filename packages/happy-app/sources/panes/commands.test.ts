import { beforeEach, describe, expect, it, vi } from 'vitest';

const navigate = vi.fn();
vi.mock('expo-router', () => ({ router: {
    navigate: (h: string) => navigate(h),
    push: (h: string) => navigate(h),
    replace: (h: string) => navigate(h),
} }));

vi.mock('./panePersistence', () => ({
    loadPaneLayout: () => null,
    savePaneLayout: () => {  },
}));

const { loopPauseRPC, loopResumeRPC, loopCancelRPC } = vi.hoisted(() => ({
    loopPauseRPC: vi.fn(async () => ({ ok: true })),
    loopResumeRPC: vi.fn(async () => ({ ok: true })),
    loopCancelRPC: vi.fn(async () => ({ ok: true })),
}));
vi.mock('@/modal', () => ({ Modal: { alert: vi.fn(), confirm: vi.fn(async () => true), prompt: vi.fn() } }));
vi.mock('@/sync/ops', () => ({
    machineSpawnNewSession: vi.fn(async () => ({ type: 'success', sessionId: 'spawned' })),
    sessionKill: vi.fn(async () => ({ success: true })),
    sessionAllow: vi.fn(),
    sessionDeny: vi.fn(),
    loopPauseRPC,
    loopResumeRPC,
    loopCancelRPC,
    wikiListRPC: vi.fn(), wikiReadRPC: vi.fn(), wikiSearchRPC: vi.fn(),
}));
vi.mock('@/sync/sync', () => ({
    sync: { sendMessage: vi.fn(), refreshSessions: vi.fn() },
}));

const sessions: Record<string, any> = {};
const sessionMessages: Record<string, any> = {};
const machines: Record<string, any> = {};
const unreadSessionIds = new Set<string>();
vi.mock('@/sync/storage', () => ({
    storage: {
        getState: () => ({ sessions, sessionMessages, machines, unreadSessionIds }),
    },
}));

import {
    cancelLoop,
    closePane,
    closeTab,
    describeWorkspace,
    focusPane,
    listLoops,
    paneNumbering,
    pauseLoop,
    readChat,
    renameTab,
    resolveProject,
    resumeLoop,
    splitPane,
    switchToTab,
} from './commands';
import { PROJECTS, projectsFromEnv } from './projects';
import { usePanesStore } from './panesStore';
import { loopsStore, type Loop } from '@/loops/loopsStore';

function makeLoop(over: Partial<Loop> & Pick<Loop, 'id' | 'sessionId'>): Loop {
    return {
        name: over.id, machineId: 'm1', prompt: 'do the thing',
        schedule: { kind: 'interval', seconds: 60 }, state: 'armed',
        nextFireAt: null, lastFiredAt: null, fireCount: 0, maxFires: 10,
        createdBy: 'agent', createdAt: '2026-08-01T00:00:00Z', ...over,
    };
}

function seed(sessionIds: string[][]) {
    usePanesStore.getState().reset();
    machines.m1 = { id: 'm1', active: true, metadata: { homeDir: '/Users/dev' } };
    for (const tabSessions of sessionIds) {
        const [first, ...rest] = tabSessions;
        const tabId = usePanesStore.getState().newTab(first);
        for (const s of rest) usePanesStore.getState().addPaneToTab(tabId, s);
        for (const s of tabSessions) {
            sessions[s] = { active: true, thinking: false, metadata: { machineId: 'm1', path: '/Users/dev/proj' } };
        }
    }
}

beforeEach(() => {
    for (const k of Object.keys(sessions)) delete sessions[k];
    for (const k of Object.keys(sessionMessages)) delete sessionMessages[k];
    for (const k of Object.keys(machines)) delete machines[k];
    navigate.mockClear();
    loopPauseRPC.mockClear();
    loopResumeRPC.mockClear();
    loopCancelRPC.mockClear();
    loopsStore.getState().reset();
    usePanesStore.getState().reset();
});

describe('verbs that change what is displayed must route', () => {
    it('switchToTab routes to the tab it switched to', () => {
        seed([['a'], ['b']]);
        navigate.mockClear();
        switchToTab(1);
        expect(navigate).toHaveBeenCalledWith('/session/a');
    });

    it('focusPane routes to the pane it focused', () => {
        seed([['a', 'b']]);
        navigate.mockClear();
        focusPane(1);
        expect(navigate).toHaveBeenCalledWith('/session/a');
    });

    it('splitPane routes to the new pane', async () => {
        seed([['a']]);
        navigate.mockClear();
        await splitPane({ direction: 'down' });
        expect(navigate).toHaveBeenCalled();
    });
});

describe('readChat', () => {
    it('returns the NEWEST messages, oldest-first', () => {
        seed([['a']]);
        sessionMessages.a = {
            messages: [
                { kind: 'agent-text', text: 'newest' },
                { kind: 'user-text', text: 'middle' },
                { kind: 'agent-text', text: 'oldest' },
            ],
        };
        const result = readChat({ limit: 2 });
        expect(result.messages).toEqual([
            { role: 'user', text: 'middle' },
            { role: 'agent', text: 'newest' },
        ]);
    });

    it('reports an empty pane without failing', () => {
        seed([['a']]);
        const result = readChat({});
        expect(result.ok).toBe(true);
        expect(result.messages).toEqual([]);
    });
});

describe('project resolution', () => {
    it('resolves exact names and spoken aliases', () => {
        Object.assign(PROJECTS, projectsFromEnv('web=/r/web, Acme=/r/acme,broken'));
        expect(Object.keys(PROJECTS)).toEqual(['web', 'acme']);
        expect(resolveProject('web')).toEqual({ key: 'web', path: '/r/web' });
        expect(resolveProject('Acme')?.key).toBe('acme');
        expect(resolveProject('the acme repo')?.key).toBe('acme');
    });

    it('refuses anything not on the list', () => {
        expect(resolveProject('/etc')).toBeNull();
        expect(resolveProject('some-other-repo')).toBeNull();
    });
});

describe('addressing', () => {
    it('numbers panes in reading order, per tab', () => {
        seed([['a', 'b'], ['c']]);
        const tabs = usePanesStore.getState().tabs;
        expect(paneNumbering(tabs[0]).map((p) => p.number)).toEqual([1, 2]);
        expect(paneNumbering(tabs[1]).map((p) => p.number)).toEqual([1]);
    });

    it('describes tabs, panes and which is active', () => {
        seed([['a'], ['b', 'c']]);
        const view = describeWorkspace();
        expect(view.tabs).toHaveLength(2);
        expect(view.activeTab).toBe(2);
        expect(view.tabs[1].panes.map((p) => p.sessionId)).toEqual(['b', 'c']);
    });

    it('reports a blocked agent as waiting, not idle', () => {
        seed([['a']]);
        sessions.a = {
            active: true,
            thinking: false,
            agentState: { requests: { r1: { tool: 'Bash' } } },
        };
        expect(describeWorkspace().tabs[0].panes[0].status).toBe('waiting-for-you');
    });
});

describe('layout verbs', () => {
    it('splits the addressed pane on the addressed tab', async () => {
        seed([['a'], ['b', 'c']]);
        switchToTab(1);
        const result = await splitPane({ direction: 'down', tab: 2, pane: 1 });
        expect(result.ok).toBe(true);
        expect(describeWorkspace().activeTab).toBe(2);
        expect(describeWorkspace().tabs[1].panes).toHaveLength(3);
        expect(describeWorkspace().tabs[0].panes).toHaveLength(1);
    });

    it('defaults to the active tab and focused pane', async () => {
        seed([['a', 'b']]);
        const before = describeWorkspace().tabs[0].panes.length;
        expect((await splitPane({ direction: 'right' })).ok).toBe(true);
        expect(describeWorkspace().tabs[0].panes.length).toBe(before + 1);
    });

    it('refuses numbers that do not exist instead of throwing', async () => {
        seed([['a']]);
        expect(switchToTab(9).ok).toBe(false);
        expect((await splitPane({ direction: 'down', tab: 9 })).ok).toBe(false);
        expect(focusPane(9).ok).toBe(false);
        expect(renameTab(9, 'x').ok).toBe(false);
    });

    it('will not close the last pane of a tab or the last tab', () => {
        seed([['a']]);
        expect(closePane({ pane: 1 }).ok).toBe(false);
        expect(closeTab(1).ok).toBe(false);
    });
});

describe('loops', () => {
    it('describeWorkspace exposes each pane\'s loops', () => {
        seed([['a']]);
        loopsStore.getState().injectFixture([makeLoop({ id: 'lp1', sessionId: 'a', name: 'watch CI' })]);
        const pane = describeWorkspace().tabs[0].panes[0];
        expect(pane.loops.map((l) => l.name)).toEqual(['watch CI']);
    });

    it('listLoops with no coordinates lists the whole registry with pane addresses', () => {
        seed([['a'], ['b']]);
        loopsStore.getState().injectFixture([
            makeLoop({ id: 'lp1', sessionId: 'a', name: 'watch CI' }),
            makeLoop({ id: 'lp2', sessionId: 'b', name: 'digest' }),
        ]);
        const r = listLoops();
        expect(r.ok).toBe(true);
        expect((r.loops as any[]).map((l) => [l.tab, l.pane, l.name]).sort())
            .toEqual([[1, 1, 'watch CI'], [2, 1, 'digest']].sort());
    });

    it('listLoops reports a loop whose session is in no open pane (null coords)', () => {
        seed([['a']]);
        loopsStore.getState().injectFixture([
            makeLoop({ id: 'lp1', sessionId: 'a', name: 'watch CI' }),
            makeLoop({ id: 'lp2', sessionId: 'orphan', name: 'offscreen' }),
        ]);
        const r = listLoops();
        const byName = Object.fromEntries((r.loops as any[]).map((l) => [l.name, l]));
        expect(byName['watch CI'].pane).toBe(1);
        expect(byName['offscreen'].tab).toBeNull();
        expect(byName['offscreen'].pane).toBeNull();
    });

    it('pauseLoop resolves a single loop without a name and hits the daemon', async () => {
        seed([['a']]);
        loopsStore.getState().injectFixture([makeLoop({ id: 'lp1', sessionId: 'a', name: 'watch CI' })]);
        const r = await pauseLoop({});
        expect(r.ok).toBe(true);
        expect(loopPauseRPC).toHaveBeenCalledWith('m1', 'lp1');
        expect(loopsStore.getState().loops.lp1.state).toBe('paused');
    });

    it('pauseLoop needs a name when a pane holds more than one loop', async () => {
        seed([['a']]);
        loopsStore.getState().injectFixture([
            makeLoop({ id: 'lp1', sessionId: 'a', name: 'watch CI' }),
            makeLoop({ id: 'lp2', sessionId: 'a', name: 'digest' }),
        ]);
        const ambiguous = await pauseLoop({});
        expect(ambiguous.ok).toBe(false);
        const ok = await pauseLoop({ name: 'watch' });
        expect(ok.ok).toBe(true);
        expect(loopPauseRPC).toHaveBeenCalledWith('m1', 'lp1');
    });

    it('resumeLoop re-arms a paused loop', async () => {
        seed([['a']]);
        loopsStore.getState().injectFixture([makeLoop({ id: 'lp1', sessionId: 'a', name: 'watch CI', state: 'paused' })]);
        const r = await resumeLoop({ name: 'watch CI' });
        expect(r.ok).toBe(true);
        expect(loopsStore.getState().loops.lp1.state).toBe('armed');
    });

    it('cancelLoop tombstones the loop so it leaves the visible set', async () => {
        seed([['a']]);
        loopsStore.getState().injectFixture([makeLoop({ id: 'lp1', sessionId: 'a', name: 'watch CI' })]);
        const r = await cancelLoop({});
        expect(r.ok).toBe(true);
        expect(loopCancelRPC).toHaveBeenCalledWith('m1', 'lp1');
        expect(describeWorkspace().tabs[0].panes[0].loops).toEqual([]);
    });

    it('refuses a missing loop instead of throwing', async () => {
        seed([['a']]);
        expect((await pauseLoop({ name: 'nope' })).ok).toBe(false);
        expect(listLoops({ pane: 1 }).ok).toBe(true);
        expect((await cancelLoop({ tab: 9 })).ok).toBe(false);
    });
});

describe('renaming', () => {
    it('a user-chosen name outranks the project label the tab would take', () => {
        seed([['a']]);
        expect(renameTab(1, 'Billing work').ok).toBe(true);
        expect(describeWorkspace().tabs[0].name).toBe('Billing work');
    });

    it('an unnamed tab is named after its project, and lists every repo it spans', () => {
        seed([['a', 'b']]);
        sessions.b.metadata.path = '/Users/dev/acme';

        expect(describeWorkspace().tabs[0].name).toBe('proj · acme');
    });

    it('an empty name hands the tab back to its project label', () => {
        seed([['a']]);
        renameTab(1, 'Billing work');

        const result = renameTab(1, '');

        expect(result.ok).toBe(true);
        expect(describeWorkspace().tabs[0].name).toBe('proj');
        expect(result.message).toContain('proj');
    });
});

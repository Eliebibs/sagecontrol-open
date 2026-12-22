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

const { sessionKill, confirm } = vi.hoisted(() => ({
    sessionKill: vi.fn<(id: string) => Promise<{ success: boolean }>>(async () => ({ success: true })),
    confirm: vi.fn<(title: string, message?: string, options?: Record<string, unknown>) => Promise<boolean>>(
        async () => false,
    ),
}));
vi.mock('@/sync/ops', () => ({
    machineSpawnNewSession: vi.fn(),
    sessionKill,
    sessionAllow: vi.fn(),
    sessionDeny: vi.fn(),
    loopPauseRPC: vi.fn(async () => ({ ok: true })),
    loopResumeRPC: vi.fn(async () => ({ ok: true })),
    loopCancelRPC: vi.fn(async () => ({ ok: true })),
    wikiListRPC: vi.fn(), wikiReadRPC: vi.fn(), wikiSearchRPC: vi.fn(),
}));
vi.mock('@/sync/sync', () => ({ sync: { sendMessage: vi.fn(), refreshSessions: vi.fn() } }));

vi.mock('@/modal', () => ({ Modal: { confirm, alert: vi.fn(), prompt: vi.fn() } }));

vi.mock('@/text', async () => {
    const { en } = await import('@/text/_default');
    return {
        t: (key: string, params?: unknown) => {
            const value = key.split('.').reduce<any>((node, part) => node?.[part], en);
            return typeof value === 'function' ? value(params) : String(value);
        },
    };
});

const sessions: Record<string, any> = {};
vi.mock('@/sync/storage', () => ({
    storage: {
        getState: () => ({ sessions, sessionMessages: {}, machines: {}, unreadSessionIds: new Set<string>() }),
    },
}));

import { closePaneWithConfirm, closeTabWithConfirm, paneCloseImpact, tabCloseImpact } from './confirmClose';
import { closeTab as voiceCloseTab, closePane as voiceClosePane } from './commands';
import { collectLeaves } from './paneTree';
import { usePanesStore } from './panesStore';

function seed(tabs: string[][], offline: string[] = []) {
    usePanesStore.getState().reset();
    for (const tabSessions of tabs) {
        const [first, ...rest] = tabSessions;
        const tabId = usePanesStore.getState().newTab(first);
        for (const s of rest) usePanesStore.getState().addPaneToTab(tabId, s);
    }
    for (const tabSessions of tabs) {
        for (const id of tabSessions) {
            sessions[id] = { active: !offline.includes(id), thinking: false, metadata: {} };
        }
    }
}

const tabIds = () => usePanesStore.getState().tabs.map((tb) => tb.id);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
    for (const k of Object.keys(sessions)) delete sessions[k];
    sessionKill.mockClear();
    confirm.mockClear();
    confirm.mockResolvedValue(false);
    navigate.mockClear();
    usePanesStore.getState().reset();
});

describe('the count in the dialog is the number of kills that follow', () => {
    it('counts every live agent in the tab', () => {
        seed([['a', 'b', 'c'], ['z']]);
        expect(tabCloseImpact(tabIds()[0])).toEqual({ label: 'Tab 1', stopping: 3 });
    });

    it('does not count offline sessions — closing stops no process', () => {
        seed([['a', 'b', 'c'], ['z']], ['b', 'c']);
        expect(tabCloseImpact(tabIds()[0])?.stopping).toBe(1);
    });

    it('does not count a session another tab still shows', () => {
        seed([['a', 'shared'], ['shared']]);
        expect(tabCloseImpact(tabIds()[0])?.stopping).toBe(1);
    });

    it('uses the tab\'s own name once it has one', () => {
        seed([['a'], ['z']]);
        usePanesStore.getState().renameTab(tabIds()[0], 'Sage 1');
        expect(tabCloseImpact(tabIds()[0])?.label).toBe('Sage 1');
    });

    it('has nothing to describe for the last tab — the store keeps it open', () => {
        seed([['a']]);
        expect(tabCloseImpact(tabIds()[0])).toBeNull();
    });
});

describe('closing a tab from the sidebar ×', () => {
    it('asks before stopping anything, naming the tab and the count', async () => {
        seed([['a', 'b', 'c'], ['z']]);
        usePanesStore.getState().renameTab(tabIds()[0], 'Sage 1');
        closeTabWithConfirm(tabIds()[0]);
        await settle();

        expect(confirm).toHaveBeenCalledTimes(1);
        const [title, body, options] = confirm.mock.calls[0];
        expect(title).toBe('Close “Sage 1”?');
        expect(body).toBe('3 running agents will be stopped. Conversations stay reachable under archived.');
        expect(options?.destructive).toBe(true);
    });

    it('says "1 running agent" — the singular case is the common one', async () => {
        seed([['a'], ['z']]);
        closeTabWithConfirm(tabIds()[0]);
        await settle();
        expect(confirm.mock.calls[0][1]).toBe(
            '1 running agent will be stopped. Conversations stay reachable under archived.',
        );
    });

    it('CANCEL leaves the tab AND every agent alive', async () => {
        seed([['a', 'b'], ['z']]);
        const target = tabIds()[0];
        confirm.mockResolvedValue(false);

        closeTabWithConfirm(target);
        await settle();

        expect(usePanesStore.getState().tabs.map((tb) => tb.id)).toContain(target);
        expect(sessionKill).not.toHaveBeenCalled();
    });

    it('CONFIRM closes the tab and stops its agents', async () => {
        seed([['a', 'b'], ['z']]);
        const target = tabIds()[0];
        confirm.mockResolvedValue(true);

        closeTabWithConfirm(target);
        await settle();

        expect(usePanesStore.getState().tabs.map((tb) => tb.id)).not.toContain(target);
        expect(sessionKill.mock.calls.map((c: any[]) => c[0]).sort()).toEqual(['a', 'b']);
    });

    it('does NOT ask when the tab holds nothing running — the dialog must not become noise', async () => {
        seed([['a', 'b'], ['z']], ['a', 'b']);
        const target = tabIds()[0];

        closeTabWithConfirm(target);
        await settle();

        expect(confirm).not.toHaveBeenCalled();
        expect(usePanesStore.getState().tabs.map((tb) => tb.id)).not.toContain(target);
    });
});

describe('closing a pane (chrome × and ⌘W)', () => {
    const focusedLeaf = () => collectLeaves(usePanesStore.getState().root)[0];

    it('names the agent and describes a single stop', async () => {
        seed([['a', 'b']]);
        sessions.a.metadata = { summary: { text: 'CI watcher' } };
        closePaneWithConfirm(focusedLeaf().id);
        await settle();

        expect(confirm.mock.calls[0][0]).toBe('Close “CI watcher”?');
        expect(confirm.mock.calls[0][1]).toBe(
            'The agent running here will be stopped. The conversation stays reachable under archived.',
        );
    });

    it('CANCEL keeps the pane and the agent', async () => {
        seed([['a', 'b']]);
        const leafId = focusedLeaf().id;
        confirm.mockResolvedValue(false);

        closePaneWithConfirm(leafId);
        await settle();

        expect(collectLeaves(usePanesStore.getState().root).map((l) => l.id)).toContain(leafId);
        expect(sessionKill).not.toHaveBeenCalled();
    });

    it('CONFIRM closes the pane and stops its agent', async () => {
        seed([['a', 'b']]);
        const leafId = focusedLeaf().id;
        confirm.mockResolvedValue(true);

        closePaneWithConfirm(leafId);
        await settle();

        expect(collectLeaves(usePanesStore.getState().root).map((l) => l.id)).not.toContain(leafId);
        expect(sessionKill).toHaveBeenCalledWith('a');
    });

    it('does not ask about the last pane in a tab — that close is a no-op', async () => {
        seed([['a']]);
        closePaneWithConfirm(focusedLeaf().id);
        await settle();
        expect(confirm).not.toHaveBeenCalled();
        expect(paneCloseImpact(focusedLeaf().id)).toBeNull();
    });

    it('does not ask about an offline pane', async () => {
        seed([['a', 'b']], ['a']);
        closePaneWithConfirm(focusedLeaf().id);
        await settle();
        expect(confirm).not.toHaveBeenCalled();
    });
});

describe('the voice layer is deliberately NOT gated', () => {
    it('commands.closeTab closes immediately, with no confirmation', () => {
        seed([['a', 'b'], ['z']]);
        const result = voiceCloseTab(1);
        expect(result.ok).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
        expect(usePanesStore.getState().tabs).toHaveLength(1);
    });

    it('commands.closePane closes immediately, with no confirmation', () => {
        seed([['a', 'b']]);
        const result = voiceClosePane({ pane: 1 });
        expect(result.ok).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
        expect(collectLeaves(usePanesStore.getState().root)).toHaveLength(1);
    });
});

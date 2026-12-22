import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentCard } from './agentsStore';

const rpc = vi.hoisted(() => ({
    setBackground: vi.fn(async () => ({ ok: true })),
    revive: vi.fn(async () => ({ ok: true, sessionId: 'revived-session', birth: 'resume' as const })),
}));

vi.mock('@/sync/ops', () => ({
    agentSetBackgroundRPC: rpc.setBackground,
    agentReviveRPC: rpc.revive,
    agentArchiveRPC: vi.fn(async () => ({ ok: true })),
    agentSetImmortalRPC: vi.fn(async () => ({ ok: true })),
}));
vi.mock('@/sync/sync', () => ({ sync: { refreshSessions: vi.fn(async () => {}) } }));
vi.mock('@/sync/storage', () => ({
    storage: { getState: () => ({ machines: {} }) },
}));

const panes = vi.hoisted(() => ({
    tabs: [{ id: 'tab-1' }] as { id: string }[],
    addPaneToTab: vi.fn(),
    newTab: vi.fn(),
    detachSessionPane: vi.fn(() => null),
    claimSession: vi.fn(),
}));
vi.mock('@/panes/panesStore', () => ({
    usePanesStore: { getState: () => panes },
}));
vi.mock('@/panes/commands', () => ({ focusSession: vi.fn() }));

import { agentsStore } from './agentsStore';
import { restoreAgentToTab } from './agentControl';

function card(over: Partial<AgentCard> & Pick<AgentCard, 'id'>): AgentCard {
    return {
        name: over.id,
        charter: '',
        digest: '',
        machineId: 'm1',
        projectPath: '/Users/dev/projects/acme',
        provider: 'claude',
        lineage: [],
        filesTouched: [],
        lastActiveAt: '2026-08-01T00:00:00Z',
        state: 'active',
        tags: [],
        ...over,
    } as AgentCard;
}

function liveCard(id = 'live') {
    return card({
        id,
        background: { backgroundedAt: 1, homeTabId: 'tab-1', homeTabName: 'Tab 1' },
        lineage: [{ sessionId: 'sess-live', endedAt: null }],
    } as any);
}

function deadCard(id = 'dead') {
    return card({
        id,
        state: 'dormant',
        background: { backgroundedAt: 1, homeTabId: 'tab-1', homeTabName: 'Tab 1' },
        lineage: [{ sessionId: 'sess-old', endedAt: '2026-08-04T17:43:46.311Z' }],
    } as any);
}

beforeEach(() => {
    agentsStore.getState().reset();
    panes.tabs = [{ id: 'tab-1' }];
    vi.clearAllMocks();
    rpc.setBackground.mockResolvedValue({ ok: true });
    rpc.revive.mockResolvedValue({ ok: true, sessionId: 'revived-session', birth: 'resume' });
});

describe('restoreAgentToTab — a live agent', () => {
    it('clears the facet and places its pane in the chosen tab', async () => {
        const c = liveCard();
        agentsStore.getState().upsertAgent(c);

        await restoreAgentToTab(c, { tabId: 'tab-1' });

        expect(panes.addPaneToTab).toHaveBeenCalledWith('tab-1', 'sess-live');
        expect(agentsStore.getState().cards[c.id].background).toBeUndefined();
    });

    it('falls back to a new tab when the picked tab was deleted meanwhile', async () => {
        const c = liveCard();
        agentsStore.getState().upsertAgent(c);
        panes.tabs = [];

        await restoreAgentToTab(c, { tabId: 'tab-1' });

        expect(panes.addPaneToTab).not.toHaveBeenCalled();
        expect(panes.newTab).toHaveBeenCalledWith('sess-live');
    });
});

describe('restoreAgentToTab — an agent whose session ended while parked', () => {
    it('REVIVES it instead of silently dropping it (the vanishing bug)', async () => {
        const c = deadCard();
        agentsStore.getState().upsertAgent(c);

        const result = await restoreAgentToTab(c, { tabId: 'tab-1' });

        expect(result.ok).toBe(true);
        expect(rpc.revive).toHaveBeenCalled();
        expect(panes.addPaneToTab.mock.calls.length + panes.newTab.mock.calls.length).toBeGreaterThan(0);
        expect(agentsStore.getState().cards[c.id].background).toBeUndefined();
    });

    it('KEEPS it in Background when the revive fails, so it is never lost', async () => {
        const c = deadCard();
        agentsStore.getState().upsertAgent(c);
        rpc.revive.mockResolvedValue({ ok: false } as any);

        const result = await restoreAgentToTab(c, { tabId: 'tab-1' });

        expect(result.ok).toBe(false);
        expect(agentsStore.getState().cards[c.id].background).toBeTruthy();
    });
});

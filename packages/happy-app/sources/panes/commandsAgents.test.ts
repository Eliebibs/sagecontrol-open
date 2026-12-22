import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ router: { navigate: () => {}, push: () => {} } }));

const { agentReviveRPC, agentArchiveRPC } = vi.hoisted(() => ({
    agentReviveRPC: vi.fn<(...a: any[]) => Promise<any>>(async () => ({ ok: true, sessionId: 'sess-new', birth: 'resume' })),
    agentArchiveRPC: vi.fn<(...a: any[]) => Promise<any>>(async () => ({ ok: true })),
}));
vi.mock('@/modal', () => ({ Modal: { alert: vi.fn(), confirm: vi.fn(async () => true), prompt: vi.fn() } }));
vi.mock('@/sync/ops', () => ({
    machineSpawnNewSession: vi.fn(async () => ({ type: 'success', sessionId: 'x' })),
    sessionKill: vi.fn(async () => ({ success: true })),
    agentReviveRPC,
    agentArchiveRPC,
    wikiListRPC: vi.fn(), wikiReadRPC: vi.fn(), wikiSearchRPC: vi.fn(),
}));
vi.mock('@/sync/sync', () => ({ sync: { sendMessage: vi.fn(), refreshSessions: vi.fn(async () => {}) } }));

const sessions: Record<string, any> = {};
vi.mock('@/sync/storage', () => ({
    storage: { getState: () => ({ sessions, sessionMessages: {}, machines: {}, unreadSessionIds: new Set() }) },
}));
vi.mock('./panePersistence', () => ({
    loadPaneLayout: () => null, savePaneLayout: () => {}, hasRunOnce: () => true, markRunOnce: () => {},
}));

import { findAgents, reviveAgent, archiveAgent, __testing } from './commands';
import { usePanesStore } from './panesStore';
import { agentsStore, type AgentCard } from '@/agents/agentsStore';

function card(over: Partial<AgentCard> & Pick<AgentCard, 'id'>): AgentCard {
    return {
        name: over.id,
        charter: 'owns the thing',
        digest: 'did stuff',
        machineId: 'm1',
        projectPath: '/x/acme',
        provider: 'claude',
        lineage: [],
        filesTouched: [],
        lastActiveAt: '2026-08-01T00:00:00Z',
        state: 'active',
        tags: [],
        ...over,
    };
}

beforeEach(() => {
    agentsStore.getState().reset();
    usePanesStore.getState().reset();
    agentReviveRPC.mockClear();
    agentArchiveRPC.mockClear();
});

describe('findAgents', () => {
    it('reports nothing when the roster is empty', () => {
        const r = findAgents();
        expect(r.ok).toBe(true);
        expect(r.agents).toEqual([]);
    });
    it('filters by a charter/name/digest word and summarises', () => {
        agentsStore.getState().injectFixture([
            card({ id: 'a', name: 'CI Watcher', charter: 'watch the build' }),
            card({ id: 'b', name: 'Deployer', charter: 'ship releases' }),
        ]);
        const r = findAgents({ query: 'build' });
        const agents = r.agents as any[];
        expect(agents.map((a) => a.name)).toEqual(['CI Watcher']);
        expect(agents[0]).toMatchObject({ project: 'acme', provider: 'claude', state: 'active' });
    });
});

describe('resolveAgent — collisions refuse, never guess', () => {
    it('resolves a unique substring match', () => {
        agentsStore.getState().injectFixture([card({ id: 'a', name: 'CI Watcher' })]);
        const r = __testing.resolveAgent({ name: 'watcher' });
        expect('error' in r).toBe(false);
    });
    it('refuses when a name matches more than one', () => {
        agentsStore.getState().injectFixture([
            card({ id: 'a', name: 'CI Watcher' }),
            card({ id: 'b', name: 'Disk Watcher' }),
        ]);
        const r = __testing.resolveAgent({ name: 'watcher' });
        expect('error' in r && r.error).toMatch(/2 agents/);
    });
    it('resolves by exact card id', () => {
        agentsStore.getState().injectFixture([card({ id: 'card-1', name: 'A' })]);
        const r = __testing.resolveAgent({ cardId: 'card-1' });
        expect('error' in r).toBe(false);
    });
    it('errors on an unknown name', () => {
        const r = __testing.resolveAgent({ name: 'ghost' });
        expect('error' in r && r.error).toMatch(/No agent matches/);
    });

    it('narrows to a candidate set, turning a roster-wide collision into a match', () => {
        const target = card({ id: 'a', name: 'CI Watcher' });
        agentsStore.getState().injectFixture([target, card({ id: 'b', name: 'Disk Watcher' })]);
        expect('error' in __testing.resolveAgent({ name: 'watcher' })).toBe(true);
        const r = __testing.resolveAgent({ name: 'watcher' }, [target]);
        expect('error' in r).toBe(false);
        expect((r as { id: string }).id).toBe('a');
    });

    it('still refuses a collision INSIDE the candidate set', () => {
        const a = card({ id: 'a', name: 'CI Watcher' });
        const b = card({ id: 'b', name: 'Disk Watcher' });
        agentsStore.getState().injectFixture([a, b, card({ id: 'c', name: 'Other' })]);
        const r = __testing.resolveAgent({ name: 'watcher' }, [a, b]);
        expect('error' in r && r.error).toMatch(/2 agents/);
    });

    it('treats a card id outside the candidate set as a miss', () => {
        const a = card({ id: 'a', name: 'A' });
        const b = card({ id: 'b', name: 'B' });
        agentsStore.getState().injectFixture([a, b]);
        expect('error' in __testing.resolveAgent({ cardId: 'b' }, [a])).toBe(true);
        expect('error' in __testing.resolveAgent({ cardId: 'a' }, [a])).toBe(false);
    });
});

describe('reviveAgent', () => {
    it('resumes with the card provider (no provider forwarded) and lands a pane', async () => {
        agentsStore.getState().injectFixture([card({ id: 'a', name: 'CI Watcher', provider: 'claude' })]);
        const r = await reviveAgent({ name: 'CI Watcher' });
        expect(r.ok).toBe(true);
        expect(r.message).toMatch(/Resumed/);
        expect(agentReviveRPC).toHaveBeenCalledWith('m1', 'a', undefined);
    });
    it('forwards a different provider (rebirth)', async () => {
        agentsStore.getState().injectFixture([card({ id: 'a', name: 'CI Watcher', provider: 'claude' })]);
        agentReviveRPC.mockResolvedValueOnce({ ok: true, sessionId: 's2', birth: 'rebirth' });
        const r = await reviveAgent({ name: 'CI Watcher', provider: 'codex' });
        expect(r.message).toMatch(/Reborn/);
        expect(agentReviveRPC).toHaveBeenCalledWith('m1', 'a', 'codex');
    });
    it('fails cleanly when the daemon rejects', async () => {
        agentsStore.getState().injectFixture([card({ id: 'a', name: 'CI Watcher' })]);
        agentReviveRPC.mockResolvedValueOnce({ ok: false, error: 'session file gone' });
        const r = await reviveAgent({ name: 'CI Watcher' });
        expect(r.ok).toBe(false);
        expect(r.message).toMatch(/session file gone/);
    });
});

describe('archiveAgent', () => {
    it('archives and flips the card optimistically', async () => {
        agentsStore.getState().injectFixture([card({ id: 'a', name: 'CI Watcher', state: 'active' })]);
        const r = await archiveAgent({ name: 'CI Watcher' });
        expect(r.ok).toBe(true);
        expect(agentArchiveRPC).toHaveBeenCalledWith('m1', 'a');
        expect(agentsStore.getState().cards['a'].state).toBe('archived');
    });
});

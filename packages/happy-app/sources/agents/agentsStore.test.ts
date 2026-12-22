import { beforeEach, describe, expect, it, vi } from 'vitest';

import { agentsStore, allAgents, agentById, type AgentCard } from './agentsStore';

function card(over: Partial<AgentCard> & Pick<AgentCard, 'id'>): AgentCard {
    return {
        name: over.id,
        charter: 'owns the thing',
        digest: 'did stuff',
        machineId: 'm1',
        projectPath: '/Users/dev/projects/acme',
        provider: 'claude',
        lineage: [],
        filesTouched: [],
        lastActiveAt: '2026-08-01T00:00:00Z',
        state: 'active',
        tags: [],
        ...over,
    };
}

beforeEach(() => agentsStore.getState().reset());

describe('setMachineAgents — per-machine reconcile', () => {
    it('does not notify subscribers when repeated host snapshots contain unchanged cards', () => {
        agentsStore.getState().setMachineAgents('m1', [card({ id: 'a' }), card({ id: 'b' })]);
        const before = agentsStore.getState();
        const listener = vi.fn();
        const unsubscribe = agentsStore.subscribe(listener);
        try {
            for (let index = 0; index < 1_000; index++) {
                agentsStore.getState().setMachineAgents('m1', [card({ id: 'a' }), card({ id: 'b' })]);
            }
            expect(agentsStore.getState()).toBe(before);
            expect(listener).not.toHaveBeenCalled();
        } finally {
            unsubscribe();
        }
    });

    it('preserves other card references when one nested value changes', () => {
        agentsStore.getState().setMachineAgents('m1', [card({ id: 'a' }), card({ id: 'b' })]);
        const unchanged = agentById('a');
        agentsStore.getState().setMachineAgents('m1', [
            card({ id: 'a' }), card({ id: 'b', tags: ['new-tag'] }),
        ]);
        expect(agentById('a')).toBe(unchanged);
        expect(agentById('b')?.tags).toEqual(['new-tag']);
    });

    it('replaces a machine\'s set wholesale', () => {
        agentsStore.getState().setMachineAgents('m1', [card({ id: 'a' }), card({ id: 'b' })]);
        expect(allAgents().map((c) => c.id).sort()).toEqual(['a', 'b']);
        agentsStore.getState().setMachineAgents('m1', [card({ id: 'a', digest: 'newer' })]);
        expect(allAgents().map((c) => c.id)).toEqual(['a']);
        expect(agentById('a')?.digest).toBe('newer');
    });

    it('never touches cards owned by other machines', () => {
        agentsStore.getState().setMachineAgents('m1', [card({ id: 'a', machineId: 'm1' })]);
        agentsStore.getState().setMachineAgents('m2', [card({ id: 'b', machineId: 'm2' })]);
        agentsStore.getState().setMachineAgents('m1', []);
        expect(allAgents().map((c) => c.id)).toEqual(['b']);
    });

    it('leaves injected fixtures (foreign machineId) untouched on reconcile', () => {
        agentsStore.getState().injectFixture([card({ id: 'fx', machineId: 'fixture-machine' })]);
        agentsStore.getState().setMachineAgents('m1', [card({ id: 'a', machineId: 'm1' })]);
        expect(allAgents().map((c) => c.id).sort()).toEqual(['a', 'fx']);
    });

    it('keeps an archived card visible (archived is NOT a tombstone)', () => {
        agentsStore.getState().setMachineAgents('m1', [card({ id: 'a', state: 'archived' })]);
        expect(allAgents().map((c) => c.id)).toEqual(['a']);
        expect(agentById('a')?.state).toBe('archived');
    });
});

describe('upsert / remove', () => {
    it('upsert adds then overwrites by id', () => {
        agentsStore.getState().upsertAgent(card({ id: 'a', state: 'active' }));
        agentsStore.getState().upsertAgent(card({ id: 'a', state: 'archived' }));
        expect(agentById('a')?.state).toBe('archived');
        expect(allAgents().map((c) => c.id)).toEqual(['a']);
    });
    it('remove drops by id', () => {
        agentsStore.getState().upsertAgent(card({ id: 'a' }));
        agentsStore.getState().removeAgent('a');
        expect(agentById('a')).toBeUndefined();
    });
});

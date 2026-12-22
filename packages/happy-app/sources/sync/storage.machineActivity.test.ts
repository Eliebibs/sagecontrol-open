import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentCardSchema, LoopSchema } from '@slopus/happy-wire';
import { agentsStore, type AgentCard } from '@/agents/agentsStore';
import { loopsStore, type Loop } from '@/loops/loopsStore';
import type { Machine, Session } from './storageTypes';

vi.mock('react-native-mmkv', () => ({
    MMKV: class {
        getString(): undefined { return undefined; }
        set(): void {}
        delete(): void {}
    },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('./sync', () => ({ sync: {} }));
vi.mock('@/components/tools/knownTools', () => ({ isMutableTool: () => false }));
vi.mock('@/text', () => ({ t: (key: string) => key }));
vi.mock('@/realtime/RealtimeSession', () => ({
    getCurrentRealtimeSessionId: () => null,
    getVoiceSession: () => null,
}));

let storage: typeof import('./storage')['storage'];
let agentsSync: typeof import('@/agents/agentsSync');
let loopsSync: typeof import('@/loops/loopsSync');

beforeAll(async () => {
    vi.stubGlobal('__DEV__', false);
    ({ storage } = await import('./storage'));
    agentsSync = await import('@/agents/agentsSync');
    loopsSync = await import('@/loops/loopsSync');
});

function machine(id: string): Machine {
    const agent: AgentCard = {
        id: `${id}-agent`, name: 'Agent', machineId: id, provider: 'claude',
        projectPath: '/project', charter: 'Test', digest: 'Test', lineage: [],
        filesTouched: [], lastActiveAt: '2026-09-25T00:00:00Z', state: 'active', tags: [],
    };
    const loop: Loop = {
        id: `${id}-loop`, name: 'Loop', machineId: id, sessionId: 's1', prompt: 'Test',
        schedule: { kind: 'interval', seconds: 60 }, state: 'armed',
        nextFireAt: null, lastFiredAt: null, fireCount: 0, maxFires: 10,
        createdBy: 'agent', createdAt: '2026-09-25T00:00:00Z',
    };
    return {
        id, seq: 1, createdAt: 1, updatedAt: 1, active: true, activeAt: 1,
        metadata: null, metadataVersion: 1,
        daemonState: { agents: [agent], loops: [loop] }, daemonStateVersion: 1,
    };
}

beforeEach(() => {
    storage.setState({ machines: {}, sessions: {}, sessionListViewData: [] });
    agentsStore.getState().reset();
    loopsStore.getState().reset();
});

afterEach(() => {
    agentsSync.stopAgentsSync();
    loopsSync.stopLoopsSync();
    vi.restoreAllMocks();
});

describe('machine activity work budget', () => {
    it('keeps a 1,000-session sidebar unchanged across 1,000 host heartbeats', () => {
        const sessions: Session[] = Array.from({ length: 1_000 }, (_, index) => ({
            id: `s${index}`, seq: 1, createdAt: index, updatedAt: 1,
            active: true, activeAt: 1, metadata: null, metadataVersion: 1,
            agentState: null, agentStateVersion: 1, thinking: false, thinkingAt: 1,
            presence: 'online',
        }));
        storage.getState().applySessions(sessions);
        const initialRows = storage.getState().sessionListViewData;
        const listener = vi.fn();
        const unsubscribe = storage.subscribe((state, previous) => {
            if (state.sessionListViewData !== previous.sessionListViewData) listener();
        });
        try {
            const host = machine('m1');
            for (let index = 0; index < 1_000; index++) {
                storage.getState().applyMachines([{ ...host, activeAt: index }]);
            }
            expect(storage.getState().machines.m1.activeAt).toBe(999);
            expect(storage.getState().sessionListViewData).toBe(initialRows);
            expect(listener).not.toHaveBeenCalled();
            storage.getState().deleteMachine('m1');
            expect(storage.getState().machines.m1).toBeUndefined();
            expect(storage.getState().sessionListViewData).toBe(initialRows);
        } finally {
            unsubscribe();
        }
    });

    it('does no registry validation on heartbeats or unrelated daemon updates', () => {
        const host = machine('m1');
        host.daemonState.agents = Array.from({ length: 223 }, (_, index) => ({
            ...host.daemonState.agents[0], id: `agent-${index}`,
        }));
        storage.getState().applyMachines([host]);
        agentsSync.startAgentsSync();
        loopsSync.startLoopsSync();
        const parseAgent = vi.spyOn(AgentCardSchema, 'safeParse');
        const parseLoop = vi.spyOn(LoopSchema, 'safeParse');
        const initialAgents = agentsStore.getState();
        const initialLoops = loopsStore.getState();
        expect(Object.keys(initialAgents.cards)).toHaveLength(223);

        for (let index = 0; index < 1_000; index++) {
            storage.getState().applyMachines([{
                ...host, activeAt: index,
                daemonState: { ...host.daemonState, unrelatedCounter: index },
            }]);
        }

        expect(parseAgent).not.toHaveBeenCalled();
        expect(parseLoop).not.toHaveBeenCalled();
        expect(agentsStore.getState()).toBe(initialAgents);
        expect(loopsStore.getState()).toBe(initialLoops);
    });

    it('validates actual registry changes once without reprocessing other hosts', () => {
        const host = machine('m1');
        storage.getState().applyMachines([host, machine('m2')]);
        agentsSync.startAgentsSync();
        loopsSync.startLoopsSync();
        const parseAgent = vi.spyOn(AgentCardSchema, 'safeParse');
        const parseLoop = vi.spyOn(LoopSchema, 'safeParse');
        storage.getState().applyMachines([{
            ...host,
            daemonState: {
                agents: [{ ...host.daemonState.agents[0], digest: 'Changed' }],
                loops: [{ ...host.daemonState.loops[0], fireCount: 1 }],
            },
        }]);
        expect(parseAgent).toHaveBeenCalledTimes(1);
        expect(parseLoop).toHaveBeenCalledTimes(1);
        expect(agentsStore.getState().cards['m1-agent'].digest).toBe('Changed');
        expect(loopsStore.getState().loops['m1-loop'].fireCount).toBe(1);

        storage.getState().applyMachines([{ ...host, daemonState: { agents: [], loops: [] } }]);
        expect(Object.keys(agentsStore.getState().cards)).toEqual(['m2-agent']);
        expect(Object.keys(loopsStore.getState().loops)).toEqual(['m2-loop']);
    });
});

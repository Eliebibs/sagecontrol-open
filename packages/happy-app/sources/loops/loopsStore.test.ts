import { beforeEach, describe, expect, it, vi } from 'vitest';

import { allLoops, loopsForSession, loopsStore, type Loop } from './loopsStore';

function loop(over: Partial<Loop> & Pick<Loop, 'id'>): Loop {
    return {
        name: over.id, sessionId: 's1', machineId: 'm1', prompt: 'p',
        schedule: { kind: 'interval', seconds: 60 }, state: 'armed',
        nextFireAt: null, lastFiredAt: null, fireCount: 0, maxFires: 10,
        createdBy: 'agent', createdAt: '2026-08-01T00:00:00Z', ...over,
    };
}

beforeEach(() => loopsStore.getState().reset());

describe('setMachineLoops — per-machine reconcile', () => {
    it('does not notify subscribers for 1,000 unchanged daemon snapshots', () => {
        loopsStore.getState().setMachineLoops('m1', [loop({ id: 'a' }), loop({ id: 'b' })]);
        const before = loopsStore.getState();
        const listener = vi.fn();
        const unsubscribe = loopsStore.subscribe(listener);
        try {
            for (let index = 0; index < 1_000; index++) {
                loopsStore.getState().setMachineLoops('m1', [loop({ id: 'a' }), loop({ id: 'b' })]);
            }
            expect(loopsStore.getState()).toBe(before);
            expect(listener).not.toHaveBeenCalled();
        } finally {
            unsubscribe();
        }
    });

    it('updates a changed nested schedule while retaining other loop references', () => {
        loopsStore.getState().setMachineLoops('m1', [loop({ id: 'a' }), loop({ id: 'b' })]);
        const unchanged = loopsStore.getState().loops.a;
        loopsStore.getState().setMachineLoops('m1', [
            loop({ id: 'a' }),
            loop({ id: 'b', schedule: { kind: 'interval', seconds: 120 } }),
        ]);
        expect(loopsStore.getState().loops.a).toBe(unchanged);
        expect(loopsStore.getState().loops.b.schedule).toEqual({ kind: 'interval', seconds: 120 });
    });

    it('replaces a machine\'s set wholesale', () => {
        loopsStore.getState().setMachineLoops('m1', [loop({ id: 'a' }), loop({ id: 'b' })]);
        expect(allLoops().map((l) => l.id).sort()).toEqual(['a', 'b']);
        loopsStore.getState().setMachineLoops('m1', [loop({ id: 'a', fireCount: 3 })]);
        expect(allLoops().map((l) => l.id)).toEqual(['a']);
        expect(loopsStore.getState().loops.a.fireCount).toBe(3);
    });

    it('never touches loops owned by other machines', () => {
        loopsStore.getState().setMachineLoops('m1', [loop({ id: 'a', machineId: 'm1' })]);
        loopsStore.getState().setMachineLoops('m2', [loop({ id: 'b', machineId: 'm2' })]);
        loopsStore.getState().setMachineLoops('m1', []);
        expect(allLoops().map((l) => l.id)).toEqual(['b']);
    });

    it('leaves injected fixtures (foreign machineId) untouched on reconcile', () => {
        loopsStore.getState().injectFixture([loop({ id: 'fx', machineId: 'fixture-machine' })]);
        loopsStore.getState().setMachineLoops('m1', [loop({ id: 'a', machineId: 'm1' })]);
        expect(allLoops().map((l) => l.id).sort()).toEqual(['a', 'fx']);
    });
});

describe('upsert / remove', () => {
    it('upsert adds then overwrites by id', () => {
        loopsStore.getState().upsertLoop(loop({ id: 'a', state: 'armed' }));
        loopsStore.getState().upsertLoop(loop({ id: 'a', state: 'paused' }));
        expect(loopsStore.getState().loops.a.state).toBe('paused');
    });
    it('remove drops by id', () => {
        loopsStore.getState().upsertLoop(loop({ id: 'a' }));
        loopsStore.getState().removeLoop('a');
        expect(loopsStore.getState().loops.a).toBeUndefined();
    });
    it('an upsert to cancelled DROPS the loop (a delete, not a hidden tombstone)', () => {
        loopsStore.getState().upsertLoop(loop({ id: 'a', state: 'armed' }));
        loopsStore.getState().upsertLoop(loop({ id: 'a', state: 'cancelled' }));
        expect(loopsStore.getState().loops.a).toBeUndefined();
    });
});

describe('cancelled tombstones are dropped, not accumulated', () => {
    it('setMachineLoops never adds a cancelled loop the daemon is still echoing', () => {
        loopsStore.getState().setMachineLoops('m1', [
            loop({ id: 'live', state: 'armed', machineId: 'm1' }),
            loop({ id: 'dead', state: 'cancelled', machineId: 'm1' }),
        ]);
        expect(Object.keys(loopsStore.getState().loops).sort()).toEqual(['live']);
    });
    it('a loop that flips to cancelled between publishes is removed from the map', () => {
        loopsStore.getState().setMachineLoops('m1', [loop({ id: 'x', state: 'armed', machineId: 'm1' })]);
        expect(loopsStore.getState().loops.x).toBeDefined();
        loopsStore.getState().setMachineLoops('m1', [loop({ id: 'x', state: 'cancelled', machineId: 'm1' })]);
        expect(loopsStore.getState().loops.x).toBeUndefined();
    });
});

describe('visibility selectors', () => {
    it('hides cancelled tombstones but keeps exhausted loops', () => {
        loopsStore.getState().injectFixture([
            loop({ id: 'armed', state: 'armed' }),
            loop({ id: 'done', state: 'exhausted' }),
            loop({ id: 'gone', state: 'cancelled' }),
        ]);
        expect(allLoops().map((l) => l.id).sort()).toEqual(['armed', 'done']);
    });
    it('loopsForSession filters to the session', () => {
        loopsStore.getState().injectFixture([
            loop({ id: 'a', sessionId: 's1' }),
            loop({ id: 'b', sessionId: 's2' }),
            loop({ id: 'c', sessionId: 's1' }),
        ]);
        expect(loopsForSession('s1').map((l) => l.id).sort()).toEqual(['a', 'c']);
        expect(loopsForSession('s2').map((l) => l.id)).toEqual(['b']);
    });
});

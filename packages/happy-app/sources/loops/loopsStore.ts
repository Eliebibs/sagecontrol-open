import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import equal from 'fast-deep-equal';
import type { Loop } from '@slopus/happy-wire';

export type { Loop, LoopSchedule, LoopState, LoopCreatedBy, LoopFireLogEntry } from '@slopus/happy-wire';

interface LoopsState {
    loops: Record<string, Loop>;
    setMachineLoops(machineId: string, loops: Loop[]): void;
    upsertLoop(loop: Loop): void;
    removeLoop(id: string): void;
    injectFixture(loops: Loop[]): void;
    reset(): void;
}

export const loopsStore = create<LoopsState>()((set) => ({
    loops: {},
    setMachineLoops: (machineId, incoming) => set((s) => {
        const loops: Record<string, Loop> = {};
        for (const [id, loop] of Object.entries(s.loops)) {
            if (loop.machineId !== machineId) loops[id] = loop;
        }
        for (const loop of incoming) {
            if (loop.state === 'cancelled') continue;
            const existing = s.loops[loop.id];
            loops[loop.id] = existing && equal(existing, loop) ? existing : loop;
        }
        if (Object.keys(loops).length === Object.keys(s.loops).length
            && Object.keys(loops).every((id) => loops[id] === s.loops[id])) return s;
        return { loops };
    }),
    upsertLoop: (loop) => set((s) => {
        if (loop.state === 'cancelled') {
            if (!s.loops[loop.id]) return s;
            const loops = { ...s.loops };
            delete loops[loop.id];
            return { loops };
        }
        return { loops: { ...s.loops, [loop.id]: loop } };
    }),
    removeLoop: (id) => set((s) => {
        if (!s.loops[id]) return s;
        const loops = { ...s.loops };
        delete loops[id];
        return { loops };
    }),
    injectFixture: (incoming) => set((s) => {
        const loops = { ...s.loops };
        for (const loop of incoming) loops[loop.id] = loop;
        return { loops };
    }),
    reset: () => set({ loops: {} }),
}));

const isVisible = (l: Loop): boolean => l.state !== 'cancelled';

export function allLoops(): Loop[] {
    return Object.values(loopsStore.getState().loops).filter(isVisible);
}

export function loopsForSession(sessionId: string): Loop[] {
    return allLoops().filter((l) => l.sessionId === sessionId);
}

export function useSessionLoops(sessionId: string): Loop[] {
    return loopsStore(useShallow((s) =>
        Object.values(s.loops).filter((l) => l.sessionId === sessionId && isVisible(l))));
}

export function useAllLoops(): Loop[] {
    return loopsStore(useShallow((s) => Object.values(s.loops).filter(isVisible)));
}

if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).__sageLoops = loopsStore;
}

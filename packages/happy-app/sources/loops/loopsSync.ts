import { LoopSchema } from '@slopus/happy-wire';

import { storage } from '@/sync/storage';

import { loopsStore, type Loop } from './loopsStore';

let started = false;
let unsub: (() => void) | null = null;

type MachineSnapshots = Record<string, { id: string; daemonState?: unknown } | undefined>;

function reconcile(machines: MachineSnapshots, previous: MachineSnapshots = {}): void {
    for (const machine of Object.values(machines)) {
        if (!machine) continue;
        const raw = (machine.daemonState as { loops?: unknown } | null | undefined)?.loops;
        const previousRaw = (previous[machine.id]?.daemonState as { loops?: unknown } | null | undefined)?.loops;
        if (raw === previousRaw) continue;
        if (!Array.isArray(raw)) continue;
        const loops: Loop[] = [];
        for (const item of raw) {
            const parsed = LoopSchema.safeParse(item);
            if (parsed.success) loops.push(parsed.data);
            else console.warn('[loops] dropping malformed loop from daemonState', parsed.error?.issues?.[0]);
        }
        loopsStore.getState().setMachineLoops(machine.id, loops);
    }
}

export function startLoopsSync(): void {
    if (started) return;
    started = true;
    reconcile(storage.getState().machines);
    let lastMachines = storage.getState().machines;
    unsub = storage.subscribe((state) => {
        if (state.machines !== lastMachines) {
            const previous = lastMachines;
            lastMachines = state.machines;
            reconcile(state.machines, previous);
        }
    });
}

export function stopLoopsSync(): void {
    if (unsub) { unsub(); unsub = null; }
    started = false;
}

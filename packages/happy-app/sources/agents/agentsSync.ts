import { AgentCardSchema } from '@slopus/happy-wire';

import { storage } from '@/sync/storage';

import { agentsStore, type AgentCard } from './agentsStore';

let started = false;
let unsub: (() => void) | null = null;

type MachineSnapshots = Record<string, { id: string; daemonState?: unknown } | undefined>;

function reconcile(machines: MachineSnapshots, previous: MachineSnapshots = {}): void {
    for (const machine of Object.values(machines)) {
        if (!machine) continue;
        const raw = (machine.daemonState as { agents?: unknown } | null | undefined)?.agents;
        const previousRaw = (previous[machine.id]?.daemonState as { agents?: unknown } | null | undefined)?.agents;
        if (raw === previousRaw) continue;
        if (!Array.isArray(raw)) continue;
        const cards: AgentCard[] = [];
        for (const item of raw) {
            const parsed = AgentCardSchema.safeParse(item);
            if (parsed.success) cards.push(parsed.data);
            else console.warn('[agents] dropping malformed card from daemonState', parsed.error?.issues?.[0]);
        }
        agentsStore.getState().setMachineAgents(machine.id, cards);
    }
}

export function startAgentsSync(): void {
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

export function stopAgentsSync(): void {
    if (unsub) { unsub(); unsub = null; }
    started = false;
}

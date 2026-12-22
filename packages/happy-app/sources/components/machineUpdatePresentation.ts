import type { MachineUpdateResult } from '@/sync/ops';

export type MachineUpdateState =
    | { kind: 'unknown' }
    | { kind: 'checking' }
    | { kind: 'current' }
    | { kind: 'behind'; count: number; dirty: boolean; commits: string[] }
    | { kind: 'applying' }
    | { kind: 'failed'; message: string };

export function machineUpdateLabel(state: MachineUpdateState): string {
    switch (state.kind) {
        case 'applying':
            return 'Updating machine service…';
        case 'checking':
        case 'unknown':
            return 'Checking machine service…';
        case 'behind':
            return `Update machine service · ${state.count}`;
        case 'failed':
            return 'Machine service update failed';
        case 'current':
            return 'Machine service up to date';
    }
}

export function machineUpdateSuccessMessage(result: MachineUpdateResult): string {
    const stashNote = result.stashRef
        ? (result.stashRestored
            ? '\n\nYour uncommitted changes were stashed and restored.'
            : `\n\nYour uncommitted changes are in ${result.stashRef} — run \`git stash pop\` there.`)
        : '';

    return `${(result.steps ?? []).join(', ')}.\n\nThe machine service is restarting; live sessions stay open.${stashNote}`;
}

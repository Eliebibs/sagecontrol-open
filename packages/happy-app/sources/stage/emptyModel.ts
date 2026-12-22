export type EmptyStageCopy =
    | { kind: 'noMachine' }
    | { kind: 'busy'; working: number; needs: number }
    | { kind: 'quiet' };

export function emptyStageCopy(input: { machineOnline: boolean; working: number; needs: number }): EmptyStageCopy {
    if (!input.machineOnline) return { kind: 'noMachine' };
    if (input.working > 0 || input.needs > 0) return { kind: 'busy', working: input.working, needs: input.needs };
    return { kind: 'quiet' };
}

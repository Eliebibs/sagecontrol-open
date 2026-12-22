export type Hydration = 'cold' | 'cached' | 'live';

export function deriveHydration(input: { isDataReady: boolean; hasPersistedAgents: boolean }): Hydration {
    if (input.isDataReady) return 'live';
    return input.hasPersistedAgents ? 'cached' : 'cold';
}


import type { SpawnSessionResult } from './ops';

export function normalizeSpawnSessionResult(result: SpawnSessionResult | { error: string }): SpawnSessionResult {
    if ('error' in result) {
        return { type: 'error', errorMessage: result.error };
    }
    return result;
}

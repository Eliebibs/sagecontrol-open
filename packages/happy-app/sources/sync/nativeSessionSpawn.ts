import type { SpawnSessionOptions, SpawnSessionResult } from './ops';

type NativeSpawnResult = SpawnSessionResult | { type: 'not-local' };

export type NativeSpawnOutcome = SpawnSessionResult & { transportFailure?: boolean };

function hasTauriBridge(): boolean {
    return typeof window !== 'undefined'
        && (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== undefined;
}

export async function tryNativeSessionSpawn(
    options: SpawnSessionOptions,
): Promise<NativeSpawnOutcome | null> {
    if (!hasTauriBridge()) {
        return null;
    }

    try {
        const { invoke } = await import('@tauri-apps/api/core');
        const result = await invoke<NativeSpawnResult>('spawn_local_session', {
            request: {
                ...options,
            },
        });
        return result.type === 'not-local' ? null : result;
    } catch (error) {
        return {
            type: 'error',
            errorMessage: error instanceof Error ? error.message : 'Desktop session launch failed',
            transportFailure: true,
        };
    }
}

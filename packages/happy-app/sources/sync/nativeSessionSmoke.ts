import { machineSpawnNewSession, type SpawnSessionOptions, type SpawnSessionResult } from './ops';

let hasStarted = false;

function hasTauriBridge(): boolean {
    return typeof window !== 'undefined'
        && (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== undefined;
}

export async function runNativeSessionSmoke(): Promise<void> {
    if (hasStarted || !hasTauriBridge()) {
        return;
    }
    hasStarted = true;

    const { invoke } = await import('@tauri-apps/api/core');
    let result: SpawnSessionResult;
    try {
        const request = await invoke<SpawnSessionOptions | null>('session_smoke_request');
        if (!request) {
            return;
        }
        result = await machineSpawnNewSession(request);
    } catch (error) {
        result = {
            type: 'error',
            errorMessage: error instanceof Error ? error.message : 'Desktop session smoke failed',
        };
    }
    await invoke('complete_session_smoke', { result });
}

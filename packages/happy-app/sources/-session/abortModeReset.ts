import type { SessionAgentModesPatch } from '@/sync/storageTypes';

export function agentModesToClearOnAbort(): SessionAgentModesPatch {
    return { permissionMode: null };
}

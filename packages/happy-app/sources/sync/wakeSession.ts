import { apiSocket } from './apiSocket';
import { storage } from './storage';
import { resolveMessageModeMeta } from './messageMeta';
import { resumeBlocker } from './resumeAvailability';
import type { ResumeSessionOptions, SpawnSessionResult } from './ops';
import type { Session } from './storageTypes';

export async function machineResumeSession(options: ResumeSessionOptions & { model?: string; permissionMode?: string }): Promise<SpawnSessionResult> {
    const { machineId, sessionId, model, permissionMode } = options;
    try {
        return await apiSocket.machineRPC<SpawnSessionResult, { sessionId: string; model?: string; permissionMode?: string }>(
            machineId,
            'resume-happy-session',
            { sessionId, model, permissionMode },
        );
    } catch (error) {
        return {
            type: 'error',
            errorMessage: error instanceof Error ? error.message : 'Failed to resume session',
        };
    }
}

const waking = new Set<string>();

export function wakeSession(session: Session): void {
    const state = storage.getState();
    const machineId = session.metadata?.machineId;
    if (!machineId || waking.has(session.id)) return;
    if (resumeBlocker(session, state.machines[machineId], session.presence === 'online')) return;

    const mode = resolveMessageModeMeta(session, state.settings);
    waking.add(session.id);
    void machineResumeSession({ machineId, sessionId: session.id, model: mode.model ?? undefined, permissionMode: mode.permissionMode })
        .then((result) => {
            if (result.type === 'error') console.warn('[wake] could not wake', session.id, result.errorMessage);
        })
        .finally(() => waking.delete(session.id));
}

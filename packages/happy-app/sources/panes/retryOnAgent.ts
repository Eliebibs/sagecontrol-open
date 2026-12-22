import { Modal } from '@/modal';
import { machineSpawnNewSession } from '@/sync/ops';
import { storage } from '@/sync/storage';
import { sync } from '@/sync/sync';
import { isMachineOnline } from '@/utils/machineUtils';

import { agentLabel, type SwitchableAgent } from './switchAgent';
import { usePanesStore } from './panesStore';

export type RetryOnAgentResult =
    | { type: 'started'; sessionId: string }
    | { type: 'failed'; reason: string };

export async function retryPromptOnAgent(
    sessionId: string,
    agent: SwitchableAgent,
    prompt: string,
): Promise<RetryOnAgentResult> {
    const trimmed = prompt.trim();
    if (!trimmed) {
        return { type: 'failed', reason: 'There is no prompt to re-send.' };
    }

    const state = storage.getState();
    const session = state.sessions[sessionId];
    const machineId = session?.metadata?.machineId;
    const directory = session?.metadata?.path;

    if (!machineId || !directory) {
        return { type: 'failed', reason: 'This session has no machine or directory recorded.' };
    }

    const machine = state.machines?.[machineId];
    if (machine && !isMachineOnline(machine)) {
        return { type: 'failed', reason: 'That machine is offline, so a new session cannot be started.' };
    }

    try {
        const result = await machineSpawnNewSession({ machineId, directory, agent });
        if (result.type !== 'success' || !result.sessionId) {
            const reason = result.type === 'error' && result.errorMessage
                ? result.errorMessage
                : `The machine did not start a ${agentLabel(agent)} session.`;
            return { type: 'failed', reason };
        }

        usePanesStore.getState().claimSession(result.sessionId);
        await sync.refreshSessions();

        await sync.sendMessage(result.sessionId, trimmed);

        return { type: 'started', sessionId: result.sessionId };
    } catch (error) {
        return {
            type: 'failed',
            reason: error instanceof Error ? error.message : `Failed to start a ${agentLabel(agent)} session.`,
        };
    }
}

export async function retryPromptOnAgentWithAlert(
    sessionId: string,
    agent: SwitchableAgent,
    prompt: string,
): Promise<string | null> {
    const result = await retryPromptOnAgent(sessionId, agent, prompt);
    if (result.type === 'failed') {
        Modal.alert(`Cannot retry on ${agentLabel(agent)}`, result.reason);
        return null;
    }
    return result.sessionId;
}

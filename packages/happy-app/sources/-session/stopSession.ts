import { sessionAbort, sessionSetAgentModes } from '@/sync/ops';
import { agentModesToClearOnAbort } from './abortModeReset';

export async function stopSession(sessionId: string, isRig: boolean): Promise<void> {
    if (!isRig) sessionSetAgentModes(sessionId, agentModesToClearOnAbort());
    await sessionAbort(sessionId);
}

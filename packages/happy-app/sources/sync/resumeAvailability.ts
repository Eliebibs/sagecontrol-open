import { isMachineOnline } from '@/utils/machineUtils';
import { isRigMetadata } from '@/sync/rig';
import type { Machine, Session } from './storageTypes';

export type ResumeBlocker =
    | 'unsupported'
    | 'alreadyRunning'
    | 'missingMachine'
    | 'missingAgentSession'
    | 'otherMachine'
    | 'machineOffline';

export function resumeBlocker(session: Session, machine: Machine | null | undefined, isConnected: boolean): ResumeBlocker | null {
    if (isRigMetadata(session.metadata) || session.metadata?.capabilities?.resume === false) return 'unsupported';
    if (isConnected) return 'alreadyRunning';
    if (!session.metadata?.machineId) return 'missingMachine';
    if (!session.metadata?.claudeSessionId && !session.metadata?.codexThreadId) return 'missingAgentSession';
    if (!machine) return 'otherMachine';
    if (!isMachineOnline(machine)) return 'machineOffline';
    return null;
}

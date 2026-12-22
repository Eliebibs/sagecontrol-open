import { storage } from '@/sync/storage';
import { sessionAllow, sessionDeny, sessionSetAgentModes } from '@/sync/ops';

export type PermissionDecision = 'allow' | 'deny';

export interface DecidePermissionInput {
    sessionId: string;
    requestId: string;
    decision: PermissionDecision;
    tool?: string | null;
    provider?: string | null;
}

export function isExitPlanTool(tool: string | null | undefined): boolean {
    return tool === 'exit_plan_mode' || tool === 'ExitPlanMode';
}

export async function decidePermission({ sessionId, requestId, decision, tool, provider }: DecidePermissionInput): Promise<void> {
    const session = storage.getState().sessions[sessionId];
    const request = session?.agentState?.requests?.[requestId];
    const resolvedTool = request?.tool ?? tool ?? '';
    const isCodex = session?.metadata?.flavor === 'codex'
        || provider === 'codex'
        || resolvedTool.startsWith('Codex');

    if (decision === 'allow') {
        if (isCodex) {
            await sessionAllow(sessionId, requestId, undefined, undefined, 'approved');
            return;
        }
        await sessionAllow(sessionId, requestId);
        if (isExitPlanTool(resolvedTool)) {
            sessionSetAgentModes(sessionId, { permissionMode: 'default' });
        }
        return;
    }

    if (isCodex) {
        await sessionDeny(sessionId, requestId, undefined, undefined, 'abort');
        return;
    }
    await sessionDeny(sessionId, requestId);
}

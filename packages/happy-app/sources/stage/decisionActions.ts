import { decidePermission } from '@/sync/decide';
import { sessionAllow, sessionSetAgentModes } from '@/sync/ops';
import type { PermissionVariant } from './decisionPolicy';

export interface DecisionContext {
    sessionId: string;
    requestId: string;
    tool: string;
    input: unknown;
    codex: boolean;
}

export async function runPermissionVariant(variant: PermissionVariant, ctx: DecisionContext): Promise<void> {
    const { sessionId, requestId, tool, input, codex } = ctx;
    const provider = codex ? 'codex' : undefined;
    switch (variant) {
        case 'allow':
            await decidePermission({ sessionId, requestId, decision: 'allow', tool, provider });
            return;
        case 'deny':
            await decidePermission({ sessionId, requestId, decision: 'deny', tool, provider });
            return;
        case 'allowAlways': {
            if (codex) {
                await sessionAllow(sessionId, requestId, undefined, undefined, 'approved_for_session');
                return;
            }
            let identifier = tool;
            const command = (input as { command?: unknown } | null | undefined)?.command;
            if (tool === 'Bash' && typeof command === 'string' && command) identifier = `Bash(${command})`;
            await sessionAllow(sessionId, requestId, undefined, [identifier]);
            return;
        }
        case 'allowAllEdits':
            await sessionAllow(sessionId, requestId, 'acceptEdits');
            sessionSetAgentModes(sessionId, { permissionMode: 'acceptEdits' });
            return;
        case 'allowEverything':
            await sessionAllow(sessionId, requestId, 'bypassPermissions');
            sessionSetAgentModes(sessionId, { permissionMode: 'bypassPermissions' });
            return;
    }
}

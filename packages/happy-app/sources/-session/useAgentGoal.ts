import * as React from 'react';
import type { AgentGoalAction } from '@/components/AgentGoalBar';
import { resolveVisibleAgentGoalStatus } from '@/components/agentGoalStatus';
import { Modal } from '@/modal';
import { sessionGoalAction } from '@/sync/ops';
import type { Session } from '@/sync/storageTypes';
import { t } from '@/text';
import { performAgentGoalAction } from './agentGoalActionHandler';

export function useAgentGoal(sessionId: string, session: Session) {
    const goal = React.useMemo(() => resolveVisibleAgentGoalStatus(session), [
        session.agentState?.agentGoalStatus,
        session.presence,
        session.metadata?.claudeSessionId,
        session.metadata?.codexThreadId,
    ]);
    const [inFlight, setInFlight] = React.useState<AgentGoalAction | null>(null);
    React.useEffect(() => { setInFlight(null); }, [sessionId]);

    const onAction = React.useCallback(async (action: AgentGoalAction) => {
        await performAgentGoalAction({
            action,
            currentGoalText: goal?.text ?? '',
            promptEditGoal: (currentGoalText) => Modal.prompt(t('components.agentGoalBar.editGoal'), undefined, {
                placeholder: t('components.agentGoalBar.currentGoal'),
                defaultValue: currentGoalText,
                cancelText: t('common.cancel'),
                confirmText: t('common.save'),
            }),
            dispatchGoalAction: (nextAction, objective) => sessionGoalAction(sessionId, nextAction, objective),
            setInFlight,
            onError: (error) => console.error('Failed to perform goal action', error),
        });
    }, [sessionId, goal?.text]);

    return { goal, inFlight, onAction };
}

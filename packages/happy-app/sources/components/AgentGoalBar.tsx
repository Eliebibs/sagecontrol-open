import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIconButton, OrbitPressable, OrbitText } from '@/orbit';
import { t } from '@/text';
import type { VisibleAgentGoalStatus } from './agentGoalStatus';

export type AgentGoalAction = 'clear' | 'stop' | 'edit';

type AgentGoalBarProps = {
    goal: VisibleAgentGoalStatus;
    onAction?: (action: AgentGoalAction) => void;
    inFlightAction?: AgentGoalAction | null;
    onPressDetails?: () => void;
};

export function AgentGoalBar(props: AgentGoalBarProps) {
    const { theme } = useUnistyles();
    const canEdit = !!props.onAction && !!props.goal.capabilities?.edit;
    const canClear = !!props.onAction && !!props.goal.capabilities?.clear;
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.orbit.space[1], minHeight: 18 }}>
            <OrbitPressable
                onPress={canEdit ? () => props.onAction?.('edit') : props.onPressDetails}
                disabled={(!canEdit && !props.onPressDetails) || props.inFlightAction === 'edit'}
                haptic="selection"
                accessibilityLabel={t('components.agentGoalBar.accessibilityLabel', { goal: props.goal.text })}
                style={{ flexShrink: 1, minWidth: 0 }}
            >
                <OrbitText variant="label" tone="soft" numberOfLines={1}>
                    <OrbitText variant="label" tone="faint" weight="semibold">{`${t('stage.header.goal')} `}</OrbitText>
                    {props.goal.text}
                </OrbitText>
            </OrbitPressable>
            {canClear ? (
                <OrbitIconButton
                    icon="close"
                    size="sm"
                    disabled={props.inFlightAction === 'clear'}
                    accessibilityLabel={t('components.agentGoalBar.clearGoal')}
                    onPress={() => props.onAction?.('clear')}
                />
            ) : null}
        </View>
    );
}

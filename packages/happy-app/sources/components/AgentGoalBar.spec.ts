import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { VisibleAgentGoalStatus } from './agentGoalStatus';

vi.mock('react-native', () => ({
    View: ({ children, ...props }: Record<string, any>) => React.createElement('View', props, children),
}));
vi.mock('react-native-unistyles', () => ({
    useUnistyles: () => ({ theme: { orbit: { space: { 1: 4 } } } }),
}));
vi.mock('@/orbit', () => ({
    OrbitText: ({ children, ...props }: Record<string, any>) => React.createElement('Text', props, children),
    OrbitPressable: ({ children, ...props }: Record<string, any>) => React.createElement('Pressable', props, children),
    OrbitIconButton: (props: Record<string, any>) => React.createElement('IconButton', props),
}));
vi.mock('@/text', () => ({
    t: (key: string, params?: { goal?: string }) => {
        const values: Record<string, string> = {
            'stage.header.goal': 'Goal:',
            'components.agentGoalBar.clearGoal': 'Clear goal',
        };
        if (key === 'components.agentGoalBar.accessibilityLabel') return `Current goal: ${params?.goal ?? ''}`;
        return values[key] ?? key;
    },
}));

import { AgentGoalBar } from './AgentGoalBar';

const goal: VisibleAgentGoalStatus = {
    status: 'active', source: 'claude', text: 'finish the current task', observedAt: 11_000, sourceSessionId: 'claude-session-1',
};
type El = React.ReactElement<Record<string, any>>;

function find(node: React.ReactNode, pred: (e: El) => boolean, acc: El[] = []): El[] {
    if (React.isValidElement(node)) {
        const e = node as El;
        if (pred(e)) acc.push(e);
        React.Children.toArray(e.props.children).forEach((c) => find(c, pred, acc));
    }
    return acc;
}
function text(node: React.ReactNode): string {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (!React.isValidElement(node)) return '';
    return React.Children.toArray((node as El).props.children).map(text).join('');
}

describe('AgentGoalBar', () => {
    it('renders the goal prefix and text on one line', () => {
        const tree = AgentGoalBar({ goal });
        expect(text(tree)).toBe('Goal: finish the current task');
    });

    it('edits on tap only when the agent allows editing', () => {
        const onAction = vi.fn();
        const editable = AgentGoalBar({ goal: { ...goal, capabilities: { edit: true } }, onAction });
        const [press] = find(editable, (e) => e.props.accessibilityLabel === 'Current goal: finish the current task');
        press.props.onPress();
        expect(onAction).toHaveBeenCalledWith('edit');

        const locked = AgentGoalBar({ goal, onAction });
        const [lockedPress] = find(locked, (e) => e.props.accessibilityLabel === 'Current goal: finish the current task');
        expect(lockedPress.props.disabled).toBe(true);
    });

    it('shows clear only with the capability and an action handler', () => {
        const onAction = vi.fn();
        expect(find(AgentGoalBar({ goal, onAction }), (e) => e.props.accessibilityLabel === 'Clear goal')).toHaveLength(0);
        const withClear = AgentGoalBar({ goal: { ...goal, capabilities: { clear: true } }, onAction });
        const [clear] = find(withClear, (e) => e.props.accessibilityLabel === 'Clear goal');
        clear.props.onPress();
        expect(onAction).toHaveBeenCalledWith('clear');
        expect(find(AgentGoalBar({ goal: { ...goal, capabilities: { clear: true } } }), (e) => e.props.accessibilityLabel === 'Clear goal')).toHaveLength(0);
    });

    it('disables clear while it is in flight', () => {
        const tree = AgentGoalBar({ goal: { ...goal, capabilities: { clear: true } }, onAction: vi.fn(), inFlightAction: 'clear' });
        const [clear] = find(tree, (e) => e.props.accessibilityLabel === 'Clear goal');
        expect(clear.props.disabled).toBe(true);
    });
});

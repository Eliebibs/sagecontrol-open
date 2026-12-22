import * as React from 'react';
import { useRenderCount } from '@/dev/renderCount';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSessionStatus } from '@/utils/sessionUtils';
import { useResponseStatus } from '@/hooks/useResponseStatus';
import { StatusGlyph, OrbitText, moveTiming, type StatusState } from '@/orbit';
import type { Session } from '@/sync/storageTypes';
import { getToolActivityLabel } from '@/utils/toolDisplay';
import { t } from '@/text';

export function StatusLine({ session }: { session: Session }) {
    useRenderCount('StatusLine');
    const status = useSessionStatus(session);
    const response = useResponseStatus(session);

    const line = React.useMemo(() => describe(session, status.state, status.statusText, response.connectionStatus !== null, response.delayed), [
        session, status.state, status.statusText, response.connectionStatus, response.delayed,
    ]);

    const opacity = useSharedValue(1);
    const lastText = React.useRef(line.text);
    React.useEffect(() => {
        if (lastText.current === line.text) return;
        lastText.current = line.text;
        opacity.value = withSequence(withTiming(0.35, moveTiming()), withTiming(1, moveTiming()));
    }, [line.text, opacity]);
    const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));

    return (
        <Animated.View style={[styles.row, fade]} accessibilityRole="text" accessibilityLabel={line.text} testID="status-line">
            <StatusGlyph state={line.state} size={8} />
            <OrbitText variant="label" tone={line.tone} numberOfLines={1} style={styles.text}>{line.text}</OrbitText>
        </Animated.View>
    );
}

type Line = { state: StatusState; tone: 'soft' | 'core' | 'needsYou' | 'faint'; text: string };

export function describe(
    session: Pick<Session, 'agentState'>,
    state: ReturnType<typeof useSessionStatus>['state'],
    statusText: string,
    waitingForReply: boolean,
    delayed: boolean,
): Line {
    if (state === 'permission_required') {
        const first = Object.values(session.agentState?.requests ?? {})[0];
        const tool = first?.tool ? getToolActivityLabel({ name: first.tool, input: first.arguments, description: null }) : '';
        return { state: 'needsYou', tone: 'needsYou', text: tool ? t('stage.status.waitingFor', { tool }) : t('stage.status.waiting') };
    }
    if (state === 'thinking' && session.agentState?.activity === 'compacting') {
        return { state: 'working', tone: 'core', text: t('stage.status.compacting') };
    }
    if (state === 'thinking') {
        const detail = statusText.split(' · ').map((p) => p.trim()).filter((p) => p && !/working/i.test(p) && !p.endsWith('…')).join(' · ');
        return { state: 'working', tone: 'core', text: detail ? `${t('stage.status.working')} · ${detail}` : t('stage.status.working') };
    }
    if (state === 'disconnected' && waitingForReply && !delayed) return { state: 'working', tone: 'core', text: t('stage.status.waking') };
    if (state === 'disconnected') {
        return { state: 'off', tone: 'faint', text: statusText ? `${t('stage.status.off')} · ${statusText}` : t('stage.status.off') };
    }
    if (delayed) return { state: 'needsYou', tone: 'needsYou', text: t('stage.status.noReply') };
    if (waitingForReply) return { state: 'working', tone: 'core', text: t('stage.status.awaitingReply') };
    return { state: 'ready', tone: 'soft', text: t('stage.status.ready') };
}

const styles = StyleSheet.create((theme) => ({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.orbit.space[2],
        paddingHorizontal: theme.orbit.space[2],
        minHeight: 20,
    },
    text: { flexShrink: 1 },
}));

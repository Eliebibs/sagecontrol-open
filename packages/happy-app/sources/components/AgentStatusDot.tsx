import * as React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Animated, {
    Easing,
    cancelAnimation,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { Text } from '@/components/StyledText';
import type { Attention } from '@/panes/commands';

export type AgentStatusDotKind = Attention | 'working';

export interface StatusDotProps {
    color: string;
    isPulsing?: boolean;
    size?: number;
    style?: StyleProp<ViewStyle>;
}
const LEGACY_PULSE_TROUGH = 0.3;

const HALO_TROUGH_RATIO = 0.43;
const HALO_SCALE = 2;
const BLOOM_END_SCALE = 1.6;

export function AgentStatusDot({
    kind,
    labelPrefix = 'status',
    showLabel = false,
    size = 8,
}: {
    kind: AgentStatusDotKind;
    labelPrefix?: string;
    showLabel?: boolean;
    size?: number;
}) {
    const { theme } = useUnistyles();
    const reducedMotion = useReducedMotion();

    const filledOpacity = useSharedValue(kind === 'blocked' || kind === 'working' ? 1 : 0);
    const hollowOpacity = useSharedValue(kind === 'unread' ? 1 : 0);
    const filledColorProgress = useSharedValue(kind === 'blocked' ? 1 : 0);
    const haloPulse = useSharedValue(kind === 'working' ? 1 : 0);
    const bloomScale = useSharedValue(1);
    const bloomOpacity = useSharedValue(0);
    const prevKind = React.useRef<AgentStatusDotKind>(kind);

    const { duration, bezier } = theme.motion;
    const standardEasing = Easing.bezier(bezier.standard[0], bezier.standard[1], bezier.standard[2], bezier.standard[3]);
    const entranceEasing = Easing.bezier(bezier.entrance[0], bezier.entrance[1], bezier.entrance[2], bezier.entrance[3]);

    React.useEffect(() => {
        const wasKind = prevKind.current;
        prevKind.current = kind;

        const fade = { duration: duration.base, easing: standardEasing };
        filledOpacity.value = withTiming(kind === 'blocked' || kind === 'working' ? 1 : 0, fade);
        hollowOpacity.value = withTiming(kind === 'unread' ? 1 : 0, fade);
        filledColorProgress.value = withTiming(kind === 'blocked' ? 1 : 0, fade);

        if (kind === 'working') {
            haloPulse.value = reducedMotion
                ? withTiming(1, fade)
                : withRepeat(
                    withSequence(
                        withTiming(HALO_TROUGH_RATIO, { duration: duration.workPulse / 2, easing: standardEasing }),
                        withTiming(1, { duration: duration.workPulse / 2, easing: standardEasing }),
                    ),
                    -1,
                    false,
                );
        } else {
            cancelAnimation(haloPulse);
            haloPulse.value = withTiming(0, { duration: duration.base, easing: standardEasing });
        }

        if (kind === 'blocked' && wasKind !== 'blocked' && !reducedMotion) {
            bloomScale.value = 1;
            bloomOpacity.value = 1;
            bloomScale.value = withTiming(BLOOM_END_SCALE, { duration: duration.slow, easing: entranceEasing });
            bloomOpacity.value = withTiming(0, { duration: duration.slow, easing: entranceEasing });
        }
    }, [kind]);

    const filledStyle = useAnimatedStyle(() => ({ opacity: filledOpacity.value }));
    const hollowStyle = useAnimatedStyle(() => ({ opacity: hollowOpacity.value }));
    const blockedFillStyle = useAnimatedStyle(() => ({ opacity: filledColorProgress.value }));
    const haloStyle = useAnimatedStyle(() => ({ opacity: haloPulse.value }));
    const bloomStyle = useAnimatedStyle(() => ({
        opacity: bloomOpacity.value,
        transform: [{ scale: bloomScale.value }],
    }));

    if (kind === 'none') return null;

    const isBlocked = kind === 'blocked';
    const dot = { width: size, height: size, borderRadius: size / 2 };
    const haloSize = size * HALO_SCALE;
    const halo = {
        width: haloSize,
        height: haloSize,
        borderRadius: haloSize / 2,
        top: (size - haloSize) / 2,
        left: (size - haloSize) / 2,
    };

    return (
        <View style={styles.wrap}>
            {isBlocked && showLabel && (
                <Text style={styles.blockedLabel} numberOfLines={1}>Blocked</Text>
            )}
            <View style={dot} accessibilityLabel={`${labelPrefix}-${kind}`}>
                <Animated.View pointerEvents="none" style={[styles.halo, halo, haloStyle]} />
                <Animated.View pointerEvents="none" style={[styles.bloom, halo, bloomStyle]} />
                <Animated.View style={[styles.abs, dot, styles.filledWorking, filledStyle]}>
                    <Animated.View style={[styles.abs, dot, styles.filledBlocked, blockedFillStyle]} />
                </Animated.View>
                <Animated.View style={[styles.abs, dot, styles.hollowUnread, hollowStyle]} />
            </View>
        </View>
    );
}

export const StatusDot = React.memo(({ color, isPulsing = false, size = 6, style }: StatusDotProps) => {
    const { theme } = useUnistyles();
    const reducedMotion = useReducedMotion();
    const opacity = useSharedValue(1);
    const { duration, bezier } = theme.motion;

    React.useEffect(() => {
        const easing = Easing.bezier(bezier.standard[0], bezier.standard[1], bezier.standard[2], bezier.standard[3]);
        if (isPulsing && !reducedMotion) {
            opacity.value = withRepeat(
                withTiming(LEGACY_PULSE_TROUGH, { duration: duration.workPulse / 2, easing }),
                -1,
                true,
            );
        } else {
            cancelAnimation(opacity);
            opacity.value = withTiming(1, { duration: duration.base, easing });
        }
        return () => cancelAnimation(opacity);
    }, [isPulsing, reducedMotion]);

    const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

    return (
        <Animated.View
            style={[
                { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
                animatedStyle,
                style,
            ]}
        />
    );
});

const styles = StyleSheet.create((theme) => ({
    wrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginLeft: 6,
    },
    abs: {
        position: 'absolute',
        top: 0,
        left: 0,
    },
    filledWorking: {
        backgroundColor: theme.colors.agent.working,
    },
    filledBlocked: {
        backgroundColor: theme.colors.agent.blocked,
    },
    hollowUnread: {
        backgroundColor: 'transparent',
        borderWidth: 1.5,
        borderColor: theme.colors.agent.unread,
    },
    halo: {
        position: 'absolute',
        backgroundColor: theme.colors.agent.workingGlow,
    },
    bloom: {
        position: 'absolute',
        borderWidth: 1.5,
        borderColor: theme.colors.agent.blocked,
        backgroundColor: 'transparent',
    },
    blockedLabel: {
        fontSize: theme.typography.size.caption,
        fontWeight: theme.typography.weight.bold,
        color: theme.colors.agent.blocked,
        letterSpacing: theme.typography.letterSpacing.normal,
    },
}));

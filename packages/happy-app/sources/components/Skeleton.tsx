import * as React from 'react';
import { DimensionValue, StyleProp, ViewStyle } from 'react-native';
import Animated, {
    Easing,
    cancelAnimation,
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

export function Skeleton({
    width,
    height = 16,
    round = false,
    style,
}: {
    width?: DimensionValue;
    height?: DimensionValue;
    round?: boolean;
    style?: StyleProp<ViewStyle>;
}) {
    const { theme } = useUnistyles();
    const highlight = useSharedValue(0);
    const { duration, bezier } = theme.motion;

    React.useEffect(() => {
        const easing = Easing.bezier(bezier.inOut[0], bezier.inOut[1], bezier.inOut[2], bezier.inOut[3]);
        highlight.value = withRepeat(
            withSequence(
                withTiming(1, { duration: duration.workPulse / 2, easing }),
                withTiming(0, { duration: duration.workPulse / 2, easing }),
            ),
            -1,
            false,
        );
        return () => cancelAnimation(highlight);
    }, []);

    const highlightStyle = useAnimatedStyle(() => ({ opacity: highlight.value }));

    return (
        <Animated.View style={[styles.base, { width, height }, round && styles.round, style]}>
            <Animated.View style={[styles.highlight, round && styles.round, highlightStyle]} />
        </Animated.View>
    );
}

const styles = StyleSheet.create((theme) => ({
    base: {
        backgroundColor: theme.colors.skeleton.base,
        borderRadius: theme.radius.md,
        overflow: 'hidden',
    },
    round: {
        borderRadius: theme.radius.round,
    },
    highlight: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: theme.colors.skeleton.highlight,
    },
}));

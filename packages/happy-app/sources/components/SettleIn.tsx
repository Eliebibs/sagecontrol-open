import * as React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import Animated, {
    Easing,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withTiming,
} from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

const SETTLE_DISTANCE = 4;

export function SettleIn({
    children,
    index = 0,
    stagger = true,
    style,
}: {
    children: React.ReactNode;
    index?: number;
    stagger?: boolean;
    style?: StyleProp<ViewStyle>;
}) {
    const { theme } = useUnistyles();
    const reduced = useReducedMotion();
    const progress = useSharedValue(reduced ? 1 : 0);
    const { duration, bezier } = theme.motion;

    React.useEffect(() => {
        if (reduced) {
            progress.value = 1;
            return;
        }
        progress.value = withDelay(
            stagger ? Math.min(index, 6) * duration.instant : 0,
            withTiming(1, {
                duration: duration.base,
                easing: Easing.bezier(bezier.entrance[0], bezier.entrance[1], bezier.entrance[2], bezier.entrance[3]),
            }),
        );
    }, []);

    const animated = useAnimatedStyle(() => ({
        opacity: progress.value,
        transform: [{ translateY: SETTLE_DISTANCE * (1 - progress.value) }],
    }));

    return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

import * as React from 'react';
import {
    cancelAnimation,
    Easing,
    useAnimatedStyle,
    useReducedMotion as useReanimatedReducedMotion,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
    type WithTimingConfig,
} from 'react-native-reanimated';
import { orbitMotion } from './tokens';

const { duration, bezier, pressScale, pressDim } = orbitMotion;

const tapEasing = Easing.bezier(bezier.tap[0], bezier.tap[1], bezier.tap[2], bezier.tap[3]);
const moveEasing = Easing.bezier(bezier.move[0], bezier.move[1], bezier.move[2], bezier.move[3]);
const enterEasing = Easing.bezier(bezier.enter[0], bezier.enter[1], bezier.enter[2], bezier.enter[3]);
const exitEasing = Easing.bezier(bezier.exit[0], bezier.exit[1], bezier.exit[2], bezier.exit[3]);

export function enterTiming(): WithTimingConfig {
    return { duration: duration.enter, easing: enterEasing };
}

export function moveTiming(): WithTimingConfig {
    return { duration: duration.move, easing: moveEasing };
}

export function exitTiming(): WithTimingConfig {
    return { duration: duration.move, easing: exitEasing };
}

export function useReducedMotion(): boolean {
    return useReanimatedReducedMotion();
}

export function useTapAnimation(options?: { disabled?: boolean }) {
    const disabled = options?.disabled ?? false;
    const reduced = useReducedMotion();
    const pressed = useSharedValue(0);
    const config: WithTimingConfig = { duration: duration.tap, easing: tapEasing };

    const animatedStyle = useAnimatedStyle(() => ({
        opacity: 1 - (1 - pressDim) * pressed.value,
        transform: [{ scale: reduced ? 1 : 1 - (1 - pressScale) * pressed.value }],
    }));

    const onPressIn = React.useCallback(() => {
        if (disabled) return;
        pressed.value = withTiming(1, config);
    }, [disabled]);
    const onPressOut = React.useCallback(() => {
        pressed.value = withTiming(0, config);
    }, []);

    return { animatedStyle, onPressIn, onPressOut };
}

export function useBreathe(active: boolean) {
    const reduced = useReducedMotion();
    const level = useSharedValue(1);

    React.useEffect(() => {
        cancelAnimation(level);
        if (!active || reduced) {
            level.value = 1;
            return;
        }
        const half = duration.breathe / 2;
        const ease = Easing.inOut(Easing.sin);
        level.value = withRepeat(
            withSequence(withTiming(0.55, { duration: half, easing: ease }), withTiming(1, { duration: half, easing: ease })),
            -1,
            false,
        );
        return () => cancelAnimation(level);
    }, [active, reduced]);

    return useAnimatedStyle(() => ({ opacity: level.value }));
}

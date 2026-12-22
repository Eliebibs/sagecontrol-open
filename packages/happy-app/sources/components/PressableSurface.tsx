import * as React from 'react';
import {
    GestureResponderEvent,
    Platform,
    Pressable,
    PressableProps,
    PressableStateCallbackType,
    StyleProp,
    ViewStyle,
} from 'react-native';
import Animated, {
    Easing,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableSurfaceProps = Omit<PressableProps, 'style'> & {
    style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
    restColor?: string;
    hoverColor?: string;
    pressColor?: string;
    noScale?: boolean;
};

export const PressableSurface = React.memo(({
    style,
    restColor = 'transparent',
    hoverColor,
    pressColor,
    noScale = false,
    disabled,
    onPressIn,
    onPressOut,
    ...props
}: PressableSurfaceProps) => {
    const { theme } = useUnistyles();
    const reducedMotion = useReducedMotion();
    const isWeb = Platform.OS === 'web';
    const resolvedHover = hoverColor ?? theme.colors.surfaceHigh;
    const resolvedPress = pressColor ?? theme.colors.surfacePressed;

    const scale = useSharedValue(1);
    const [pressed, setPressed] = React.useState(false);
    const { duration, bezier, pressScale } = theme.motion;
    const standardEasing = Easing.bezier(bezier.standard[0], bezier.standard[1], bezier.standard[2], bezier.standard[3]);

    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }],
    }));

    const handlePressIn = React.useCallback((event: GestureResponderEvent) => {
        if (!disabled) {
            setPressed(true);
            scale.value = reducedMotion || noScale ? 1 : withTiming(pressScale, { duration: duration.instant, easing: standardEasing });
        }
        onPressIn?.(event);
    }, [disabled, onPressIn, scale, pressScale, duration.instant, reducedMotion, noScale]);

    const handlePressOut = React.useCallback((event: GestureResponderEvent) => {
        setPressed(false);
        scale.value = reducedMotion || noScale ? 1 : withTiming(1, { duration: duration.fast, easing: standardEasing });
        onPressOut?.(event);
    }, [onPressOut, scale, duration.fast, reducedMotion, noScale]);

    if (isWeb) {
        return (
            <Pressable
                {...props}
                disabled={disabled}
                onPressIn={onPressIn}
                onPressOut={onPressOut}
                style={(state) => {
                    const s = state as PressableStateCallbackType & { hovered?: boolean; focused?: boolean };
                    return [
                        {
                            backgroundColor: s.pressed
                                ? resolvedPress
                                : (s.hovered ? resolvedHover : restColor),
                            opacity: disabled ? 0.5 : 1,
                            transform: s.pressed && !noScale && !reducedMotion ? [{ scale: pressScale }] : undefined,
                            transitionProperty: 'background-color, transform',
                            transitionDuration: `${reducedMotion ? 0 : s.pressed ? duration.instant : duration.fast}ms`,
                            transitionTimingFunction: theme.motion.easing.standard,
                            ...(s.focused ? {
                                outlineWidth: theme.workspace.focusWidth,
                                outlineStyle: 'solid',
                                outlineColor: theme.colors.focusRing,
                                outlineOffset: -theme.workspace.focusOffset,
                            } : { outlineWidth: 0 }),
                        } as unknown as ViewStyle,
                        typeof style === 'function' ? style(state) : style,
                    ];
                }}
            />
        );
    }

    return (
        <AnimatedPressable
            {...props}
            disabled={disabled}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            style={[
                {
                    backgroundColor: pressed ? resolvedPress : restColor,
                    opacity: disabled ? 0.5 : 1,
                },
                typeof style === 'function' ? style({ pressed } as PressableStateCallbackType) : style,
                !noScale && animatedStyle,
            ]}
        />
    );
});

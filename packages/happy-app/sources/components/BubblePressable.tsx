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
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type BubblePressableProps = Omit<PressableProps, 'style'> & {
    style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
    pressedStyle?: StyleProp<ViewStyle>;
    bubbleScale?: number;
};

export const BubblePressable = React.memo(({
    style,
    pressedStyle,
    bubbleScale,
    disabled,
    onPressIn,
    onPressOut,
    ...props
}: BubblePressableProps) => {
    const { theme } = useUnistyles();
    const { duration, bezier } = theme.motion;
    const inflateScale = bubbleScale ?? theme.motion.inflateScale;
    const standardEasing = Easing.bezier(bezier.standard[0], bezier.standard[1], bezier.standard[2], bezier.standard[3]);
    const scale = useSharedValue(1);
    const [pressed, setPressed] = React.useState(false);
    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }],
    }));

    const handlePressIn = React.useCallback((event: GestureResponderEvent) => {
        if (!disabled) {
            setPressed(true);
            scale.value = withTiming(inflateScale, {
                duration: duration.instant,
                easing: standardEasing,
            });
        }
        onPressIn?.(event);
    }, [inflateScale, disabled, onPressIn, scale, duration.instant]);

    const handlePressOut = React.useCallback((event: GestureResponderEvent) => {
        setPressed(false);
        scale.value = withTiming(1, {
            duration: duration.fast,
            easing: standardEasing,
        });
        onPressOut?.(event);
    }, [onPressOut, scale, duration.fast]);

    // Bubble feedback belongs to the mobile glass controls. Keep desktop
    // interaction identical to the previous plain Pressable behavior.
    if (Platform.OS === 'web') {
        return (
            <Pressable
                {...props}
                disabled={disabled}
                onPressIn={onPressIn}
                onPressOut={onPressOut}
                style={(state) => [
                    typeof style === 'function' ? style(state) : style,
                    state.pressed && pressedStyle,
                ]}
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
                typeof style === 'function' ? style({ pressed } as PressableStateCallbackType) : style,
                pressed && pressedStyle,
                animatedStyle,
            ]}
        />
    );
});

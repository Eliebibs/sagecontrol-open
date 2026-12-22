import * as React from 'react';
import { Platform, Pressable, type AccessibilityRole, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { haptic, type HapticKind } from './haptics';
import { useTapAnimation } from './motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type OrbitPressableProps = {
    onPress?: (event: GestureResponderEvent) => void;
    onLongPress?: (event: GestureResponderEvent) => void;
    haptic?: HapticKind | false;
    disabled?: boolean;
    hover?: boolean;
    hoverColor?: string;
    style?: StyleProp<ViewStyle>;
    children?: React.ReactNode;
    accessibilityLabel?: string;
    accessibilityRole?: AccessibilityRole;
    accessibilityState?: PressableProps['accessibilityState'];
    hitSlop?: PressableProps['hitSlop'];
    testID?: string;
};

export function OrbitPressable({
    onPress, onLongPress, haptic: hapticKind = 'selection', disabled, hover, hoverColor, style, children,
    accessibilityLabel, accessibilityRole = 'button', accessibilityState, hitSlop, testID,
}: OrbitPressableProps) {
    const { theme } = useUnistyles();
    const isWeb = Platform.OS === 'web';
    const { animatedStyle, onPressIn, onPressOut } = useTapAnimation({ disabled });
    const [hovered, setHovered] = React.useState(false);
    const [focused, setFocused] = React.useState(false);

    const handlePress = (e: GestureResponderEvent) => {
        if (hapticKind !== false) haptic(hapticKind);
        onPress?.(e);
    };

    const webProps = isWeb ? ({
        onHoverIn: () => setHovered(true),
        onHoverOut: () => setHovered(false),
        onFocus: (e: { target?: unknown }) => {
            const el = e.target as { matches?: (s: string) => boolean } | undefined;
            let visible = true;
            try { visible = el?.matches?.(':focus-visible') ?? true; } catch { visible = true; }
            setFocused(visible);
        },
        onBlur: () => setFocused(false),
    } as object) : null;

    const webStyle = isWeb ? ({
        cursor: disabled ? 'default' : 'pointer',
        transitionProperty: 'background-color',
        transitionDuration: `${theme.orbit.motion.duration.tap}ms`,
        transitionTimingFunction: theme.orbit.motion.easing.tap,
        ...(focused ? {
            outlineWidth: 2,
            outlineStyle: 'solid',
            outlineColor: theme.orbit.colors.coreGlow,
        } : { outlineWidth: 0 }),
    } as unknown as ViewStyle) : null;

    return (
        <AnimatedPressable
            {...webProps}
            testID={testID}
            onPress={onPress || hapticKind !== false ? handlePress : undefined}
            onLongPress={onLongPress}
            onPressIn={onPressIn}
            onPressOut={onPressOut}
            disabled={disabled}
            hitSlop={hitSlop}
            accessibilityRole={accessibilityRole}
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ ...accessibilityState, disabled: !!disabled }}
            style={[
                style,
                isWeb && hover && hovered && !disabled ? { backgroundColor: hoverColor ?? theme.orbit.colors.raised } : null,
                webStyle,
                disabled ? { opacity: theme.orbit.motion.disabledDim } : animatedStyle,
            ]}
        >
            {children}
        </AnimatedPressable>
    );
}

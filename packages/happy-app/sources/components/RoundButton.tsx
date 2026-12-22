import * as React from 'react';
import { Platform, Pressable, StyleProp, Text, TextStyle, View, ViewStyle } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Spinner } from './Spinner';

export type RoundButtonSize = 'large' | 'normal' | 'small';
const sizes: { [key in RoundButtonSize]: { height: number, hitSlop: number } } = {
    large: { height: 48, hitSlop: 0 },
    normal: { height: 32, hitSlop: 8 },
    small: { height: 24, hitSlop: 12 }
}

export type RoundButtonDisplay = 'default' | 'secondary' | 'inverted' | 'destructive';

const stylesheet = StyleSheet.create((theme) => ({
    loadingContainer: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    contentContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 64,
        paddingHorizontal: theme.spacing.lg,
    },
    text: {
        fontFamily: theme.typography.family.sansMedium,
        includeFontPadding: false,
    },
}));

export const RoundButton = React.memo((props: {
    size?: RoundButtonSize,
    display?: RoundButtonDisplay,
    title?: any,
    style?: StyleProp<ViewStyle>,
    textStyle?: StyleProp<TextStyle>,
    disabled?: boolean,
    loading?: boolean,
    onPress?: () => void,
    action?: () => Promise<any>,
    accessibilityLabel?: string,
    accessibilityRole?: 'button',
}) => {
    const { theme } = useUnistyles();
    const styles = stylesheet;
    const [loading, setLoading] = React.useState(false);
    const doLoading = props.loading !== undefined ? props.loading : loading;
    const doAction = React.useCallback(() => {
        if (props.onPress) {
            props.onPress();
            return;
        }
        if (props.action) {
            setLoading(true);
            (async () => {
                try {
                    await props.action!();
                } finally {
                    setLoading(false);
                }
            })();
        }
    }, [props.onPress, props.action]);
    const displays: { [key in RoundButtonDisplay]: {
        textColor: string,
        backgroundColor: string,
        backgroundColorHover: string,
        backgroundColorPressed: string,
        borderColor: string,
    } } = {
        default: {
            backgroundColor: theme.colors.button.primary.background,
            backgroundColorHover: theme.colors.accentBright,
            backgroundColorPressed: theme.colors.accentPressed,
            textColor: theme.colors.onAccent,
            borderColor: 'transparent',
        },
        secondary: {
            backgroundColor: theme.colors.surfaceHigh,
            backgroundColorHover: theme.colors.surfaceHighest,
            backgroundColorPressed: theme.colors.surfacePressed,
            textColor: theme.colors.text,
            borderColor: theme.colors.border,
        },
        inverted: {
            backgroundColor: 'transparent',
            backgroundColorHover: theme.colors.surfaceHigh,
            backgroundColorPressed: theme.colors.surfacePressed,
            textColor: theme.colors.textSecondary,
            borderColor: 'transparent',
        },
        destructive: {
            backgroundColor: 'transparent',
            backgroundColorHover: theme.colors.surfaceHigh,
            backgroundColorPressed: theme.colors.surfacePressed,
            textColor: theme.colors.danger,
            borderColor: 'transparent',
        }
    }

    const webTransition = Platform.OS === 'web' ? {
        transitionProperty: 'transform, opacity, background-color, border-color',
        transitionDuration: `${theme.motion.duration.fast}ms`,
        transitionTimingFunction: theme.motion.easing.standard,
    } as any : null;

    const size = sizes[props.size || 'large'];
    const fontSize = props.size === 'large' || !props.size
        ? theme.typography.size.title3
        : props.size === 'normal' ? theme.typography.size.callout : theme.typography.size.small;
    const display = displays[props.display || 'default'];
    const content = (
        <View
            style={[
                styles.contentContainer,
                { height: size.height - 2 },
            ]}
        >
            {doLoading && (
                <View style={styles.loadingContainer}>
                    <Spinner color={display.textColor} size='small' />
                </View>
            )}
            <Text
                style={[
                    styles.text,
                    {
                        opacity: doLoading ? 0 : 1,
                        color: display.textColor,
                        fontSize,
                        letterSpacing: theme.typography.tracking.callout,
                    },
                    props.textStyle,
                ]}
                numberOfLines={1}
            >
                {props.title}
            </Text>
        </View>
    );

    return (
        <Pressable
            disabled={doLoading || props.disabled}
            hitSlop={size.hitSlop}
            style={(p: any) => ([
                {
                    borderRadius: theme.radius.lg,
                    backgroundColor: display.backgroundColor,
                    borderWidth: 1,
                    borderColor: display.borderColor,
                    opacity: props.disabled ? 0.5 : 1,
                    overflow: 'hidden',
                },
                webTransition,
                Platform.OS === 'web' && p.hovered && !props.disabled && !p.pressed ? {
                    backgroundColor: display.backgroundColorHover,
                } : null,
                Platform.OS === 'web' ? (p.focused ? {
                    outlineWidth: theme.workspace.focusWidth,
                    outlineStyle: 'solid',
                    outlineColor: theme.colors.focusRing,
                    outlineOffset: theme.workspace.focusOffset,
                } as any : { outlineWidth: 0 } as any) : null,
                p.pressed && !props.disabled ? {
                    backgroundColor: display.backgroundColorPressed,
                    transform: [{ scale: theme.motion.pressScale }],
                } : null,
                props.style])}
            onPress={doAction}
            accessibilityLabel={props.accessibilityLabel}
            accessibilityRole={props.accessibilityRole}
        >
            {content}
        </Pressable>
    )
});

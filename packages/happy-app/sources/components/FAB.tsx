import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Platform, View, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { MobileGlassSurface } from './MobileGlass';

const FAB_SIZE = 56;

const stylesheet = StyleSheet.create((theme, runtime) => ({
    container: {
        position: 'absolute',
        right: theme.spacing.lg,
    },
    button: {
        borderRadius: theme.radius.xxl,
        width: FAB_SIZE,
        height: FAB_SIZE,
        padding: Platform.select({ web: theme.spacing.lg, default: 0 }),
        overflow: 'visible',
        ...(Platform.OS === 'web' ? theme.elevation.medium : {}),
        ...Platform.select({
            web: {
                transitionProperty: 'transform, background-color, box-shadow',
                transitionDuration: `${theme.motion.duration.fast}ms`,
                transitionTimingFunction: theme.motion.easing.standard,
            },
            default: {},
        }) as object,
    },
    buttonDefault: {
        backgroundColor: Platform.select({ web: theme.colors.fab.background, default: 'transparent' }),
    },
    buttonHovered: {
        backgroundColor: Platform.select({ web: theme.colors.accentBright, default: 'transparent' }),
        transform: Platform.select({ web: [{ translateY: -1 }], default: [] }),
    },
    buttonFocused: Platform.select({
        web: {
            outlineWidth: theme.workspace.focusWidth,
            outlineStyle: 'solid',
            outlineColor: theme.colors.focusRing,
            outlineOffset: theme.workspace.focusOffset,
        },
        default: {},
    }) as object,
    buttonPressed: {
        backgroundColor: Platform.select({ web: theme.colors.fab.backgroundPressed, default: 'transparent' }),
        opacity: Platform.select({ web: 1, default: 0.72 }),
        transform: [{ scale: theme.motion.pressScale }],
    },
    glass: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.radius.xxl,
        overflow: 'hidden',
        backgroundColor: Platform.select({ web: 'transparent', android: theme.colors.glass.backgroundStrong, default: 'transparent' }),
        borderWidth: Platform.select({ web: 0, default: StyleSheet.hairlineWidth }),
        borderColor: theme.colors.glass.border,
        shadowColor: theme.colors.glass.shadow,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: Platform.select({ web: 0, default: 1 }),
        shadowRadius: 18,
        elevation: Platform.select({ android: 8, default: 0 }),
    },
}));

export const FAB = React.memo(({ onPress }: { onPress: () => void }) => {
    const { theme } = useUnistyles();
    const styles = stylesheet;
    const safeArea = useSafeAreaInsets();
    return (
        <View
            style={[
                styles.container,
                { bottom: safeArea.bottom + theme.spacing.lg }
            ]}
        >
            <Pressable
                style={({ pressed, hovered, focused }: any) => [
                    styles.button,
                    pressed ? styles.buttonPressed : (hovered ? styles.buttonHovered : styles.buttonDefault),
                    focused && styles.buttonFocused,
                ]}
                onPress={onPress}
                accessibilityRole="button"
            >
                {Platform.OS === 'web' ? (
                    <Ionicons name="add" size={theme.iconSize.xlarge} color={theme.colors.fab.icon} />
                ) : (
                    <MobileGlassSurface interactive intensity={76} style={styles.glass}>
                        <Ionicons name="add" size={theme.iconSize.xlarge} color={theme.colors.fab.icon} />
                    </MobileGlassSurface>
                )}
            </Pressable>
        </View>
    )
});

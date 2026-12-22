import * as React from 'react';
import { StyleProp, Text, View, ViewStyle } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { PressableSurface } from './PressableSurface';

export function Chip({
    label,
    active = false,
    onPress,
    icon,
    style,
    accessibilityLabel,
}: {
    label?: string;
    active?: boolean;
    onPress?: () => void;
    icon?: React.ReactNode;
    style?: StyleProp<ViewStyle>;
    accessibilityLabel?: string;
}) {
    const { theme } = useUnistyles();
    const inner = (
        <>
            {icon}
            {label ? (
                <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
                    {label}
                </Text>
            ) : null}
        </>
    );

    if (onPress) {
        return (
            <PressableSurface
                onPress={onPress}
                restColor={active ? theme.colors.accentMuted : theme.colors.surfaceHigh}
                hoverColor={active ? theme.colors.accentMuted : theme.colors.surfaceHighest}
                pressColor={theme.colors.surfacePressed}
                style={[styles.chip, active && styles.chipActive, style]}
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel ?? label}
            >
                {inner}
            </PressableSurface>
        );
    }

    return (
        <View style={[styles.chip, active ? styles.chipActiveStatic : styles.chipStatic, style]}>
            {inner}
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        paddingHorizontal: theme.spacing.md - 2,
        paddingVertical: theme.spacing.xs,
        borderRadius: theme.radius.round,
        borderWidth: 1,
        borderColor: theme.colors.border,
        overflow: 'hidden',
    },
    chipStatic: {
        backgroundColor: theme.colors.surfaceHigh,
    },
    chipActive: {
        borderColor: theme.colors.accentBorder,
    },
    chipActiveStatic: {
        backgroundColor: theme.colors.accentMuted,
        borderColor: theme.colors.accentBorder,
    },
    label: {
        fontFamily: theme.typography.family.sansMedium,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
        letterSpacing: theme.typography.tracking.footnote,
        color: theme.colors.textSecondary,
    },
    labelActive: {
        color: theme.colors.accent,
    },
}));

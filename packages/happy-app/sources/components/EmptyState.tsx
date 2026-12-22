import * as React from 'react';
import { StyleProp, Text, View, ViewStyle } from 'react-native';
import { Ionicons, Octicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { RoundButton } from './RoundButton';

export function EmptyState({
    icon,
    octicon,
    title,
    subtitle,
    actionTitle,
    onAction,
    style,
}: {
    icon?: keyof typeof Ionicons.glyphMap;
    octicon?: keyof typeof Octicons.glyphMap;
    title: string;
    subtitle?: string;
    actionTitle?: string;
    onAction?: () => void;
    style?: StyleProp<ViewStyle>;
}) {
    const { theme } = useUnistyles();
    return (
        <View style={[styles.wrap, style]}>
            {octicon ? (
                <Octicons name={octicon} size={theme.iconSize.xlarge} color={theme.colors.textFaint} />
            ) : icon ? (
                <Ionicons name={icon} size={theme.iconSize.xlarge} color={theme.colors.textFaint} />
            ) : null}
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            {actionTitle && onAction ? (
                <View style={styles.action}>
                    <RoundButton size="normal" title={actionTitle} onPress={onAction} />
                </View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    wrap: {
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.spacing.sm,
        paddingVertical: theme.spacing.xxxl,
        paddingHorizontal: theme.spacing.xxl,
    },
    title: {
        fontFamily: theme.typography.family.sansSemibold,
        fontSize: theme.typography.size.title3,
        lineHeight: theme.typography.lineHeight.title3,
        letterSpacing: theme.typography.tracking.title3,
        color: theme.colors.text,
        textAlign: 'center',
        marginTop: theme.spacing.xs,
    },
    subtitle: {
        fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        color: theme.colors.textMuted,
        textAlign: 'center',
    },
    action: {
        marginTop: theme.spacing.md,
    },
}));

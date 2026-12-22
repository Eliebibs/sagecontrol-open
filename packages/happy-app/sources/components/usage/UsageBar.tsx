import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/StyledText';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

interface UsageBarProps {
    label: string;
    value: number;
    maxValue: number;
    color?: string;
    showPercentage?: boolean;
    height?: number;
    compact?: boolean;
}

const styles = StyleSheet.create((theme) => ({
    container: {
        marginVertical: theme.spacing.sm,
    },
    compactContainer: {
        marginVertical: 0,
    },
    labelRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: theme.spacing.xs,
    },
    compactLabelRow: {
        marginBottom: 2,
        gap: theme.spacing.sm,
    },
    label: {
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.text,
    },
    compactLabel: {
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.sansSemibold,
        color: theme.colors.textSecondary,
    },
    value: {
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.textSecondary,
    },
    compactValue: {
        fontSize: theme.typography.size.caption,
    },
    barContainer: {
        height: 8,
        backgroundColor: theme.colors.surfaceHigh,
        borderRadius: theme.radius.sm,
        overflow: 'hidden',
    },
    barFill: {
        height: '100%',
        borderRadius: theme.radius.sm,
    }
}));

export const UsageBar: React.FC<UsageBarProps> = ({
    label,
    value,
    maxValue,
    color,
    showPercentage = false,
    height = 8,
    compact = false
}) => {
    const { theme } = useUnistyles();
    const percentage = maxValue > 0 ? (value / maxValue) * 100 : 0;
    const fillColor = color || theme.colors.accent;

    const displayValue = showPercentage
        ? `${percentage.toFixed(1)}%`
        : value.toLocaleString();

    return (
        <View style={[styles.container, compact && styles.compactContainer]}>
            <View style={[styles.labelRow, compact && styles.compactLabelRow]}>
                <Text style={[styles.label, compact && styles.compactLabel]}>{label}</Text>
                <Text style={[styles.value, compact && styles.compactValue]}>{displayValue}</Text>
            </View>
            <View style={[styles.barContainer, { height }]}>
                <View
                    style={[
                        styles.barFill,
                        {
                            width: `${Math.min(percentage, 100)}%`,
                            backgroundColor: fillColor
                        }
                    ]}
                />
            </View>
        </View>
    );
};

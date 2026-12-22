import React from 'react';
import { View, Text } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Session } from '@/sync/storageTypes';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { t } from '@/text';
import { Chip } from './Chip';

interface EmptyMessagesProps {
    session: Session;
    modelLabel?: string | null;
    permissionLabel?: string | null;
    onSuggestionPress?: (text: string) => void;
}

export function EmptyMessages({ session, onSuggestionPress }: EmptyMessagesProps) {
    const { theme } = useUnistyles();
    const title = session.metadata?.summary?.text?.trim() || null;

    const suggestions = [
        t('session.charter.suggestionOrient'),
        t('session.charter.suggestionChanges'),
        t('session.charter.suggestionTests'),
    ];

    return (
        <Animated.View
            entering={FadeIn.duration(theme.motion.duration.base)}
            exiting={FadeOut.duration(theme.motion.duration.fast)}
            style={styles.container}
        >
            <View style={styles.card}>
                <Text style={[styles.agentName, !title && styles.agentNamePlaceholder]} numberOfLines={2}>
                    {title ?? t('session.untitled')}
                </Text>

                <View style={styles.divider} />

                <Text style={styles.promptHint}>{t('session.charter.startHint')}</Text>
                <View style={styles.suggestionRow}>
                    {suggestions.map((suggestion) => (
                        <Chip
                            key={suggestion}
                            label={suggestion}
                            onPress={onSuggestionPress ? () => onSuggestionPress(suggestion) : undefined}
                        />
                    ))}
                </View>
            </View>
        </Animated.View>
    );
}

const styles = StyleSheet.create((theme) => ({
    container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: theme.spacing.xl,
        width: '100%',
    },
    card: {
        width: '100%',
        maxWidth: 440,
        backgroundColor: theme.colors.surfaceHigh,
        borderRadius: theme.radius.xl,
        borderWidth: 1,
        borderColor: theme.colors.border,
        padding: theme.spacing.xl,
        gap: theme.spacing.md,
    },
    agentName: {
        fontFamily: theme.typography.family.sansSemibold,
        fontSize: theme.typography.size.title3,
        lineHeight: theme.typography.lineHeight.title3,
        letterSpacing: theme.typography.tracking.title3,
        color: theme.colors.text,
    },
    agentNamePlaceholder: {
        color: theme.colors.textMuted,
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: theme.colors.divider,
        marginVertical: theme.spacing.xs,
    },
    promptHint: {
        fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
        letterSpacing: theme.typography.tracking.footnote,
        color: theme.colors.textMuted,
    },
    suggestionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: theme.spacing.sm,
    },
}));

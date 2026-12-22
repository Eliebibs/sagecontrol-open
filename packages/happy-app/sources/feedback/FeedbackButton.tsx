import * as React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { t } from '@/text';
import { openFeedback } from './feedbackController';
import { FeedbackToast } from './FeedbackToast';

interface FeedbackButtonProps {
    variant?: 'sidebar' | 'floating' | 'inline' | 'ghost';
    bottomInset?: number;
}

export const FeedbackButton = React.memo(({ variant = 'sidebar', bottomInset = 0 }: FeedbackButtonProps) => {
    const { theme } = useUnistyles();
    const [busy, setBusy] = React.useState(false);

    const handlePress = React.useCallback(async () => {
        if (busy) return;
        setBusy(true);
        try {
            await openFeedback();
        } finally {
            setBusy(false);
        }
    }, [busy]);

    if (variant === 'inline') {
        return (
            <View style={styles.inlineWrap} pointerEvents="box-none">
                <FeedbackToast />
                <Pressable
                    onPress={handlePress}
                    accessibilityLabel="Send feedback"
                    accessibilityRole="button"
                    disabled={busy}
                    hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}
                    style={({ pressed, hovered }: any) => [
                        styles.inlineBtn,
                        hovered && styles.inlineBtnHover,
                        pressed && styles.pressed,
                    ]}
                    {...({ dataSet: { feedbackButton: 'inline' } } as any)}
                >
                    <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={theme.iconSize.small}
                        color={theme.colors.textSecondary}
                    />
                    <Text style={styles.inlineLabel} numberOfLines={1}>Feedback</Text>
                </Pressable>
            </View>
        );
    }

    if (variant === 'ghost') {
        return (
            <View style={styles.ghostWrap} pointerEvents="box-none">
                <FeedbackToast />
                <Pressable
                    onPress={handlePress}
                    accessibilityLabel={t('home.sendFeedback')}
                    accessibilityRole="button"
                    disabled={busy}
                    style={({ pressed, hovered }: any) => [
                        styles.ghostBtn,
                        hovered && styles.ghostBtnHover,
                        pressed && styles.pressed,
                    ]}
                    {...({ dataSet: { feedbackButton: 'ghost' } } as any)}
                >
                    <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={theme.iconSize.medium}
                        color={theme.colors.textMuted}
                    />
                    <Text style={styles.ghostLabel} numberOfLines={1}>{t('home.sendFeedback')}</Text>
                </Pressable>
            </View>
        );
    }

    if (variant === 'floating') {
        return (
            <View style={[styles.floatingWrap, bottomInset > 0 && { bottom: bottomInset }]} pointerEvents="box-none">
                <FeedbackToast />
                <Pressable
                    onPress={handlePress}
                    accessibilityLabel="Send feedback"
                    disabled={busy}
                    style={({ pressed }) => [styles.floating, pressed && styles.floatingPressed]}
                    {...({ dataSet: { feedbackButton: 'floating' } } as any)}
                >
                    <Ionicons name="chatbubble-ellipses-outline" size={theme.iconSize.medium} color={theme.colors.fab.icon} />
                </Pressable>
            </View>
        );
    }

    return (
        <View style={styles.sidebarWrap}>
            <FeedbackToast />
            <Pressable
                onPress={handlePress}
                accessibilityLabel="Send feedback"
                disabled={busy}
                style={({ pressed, hovered }: any) => [
                    styles.sidebarBtn,
                    hovered && styles.sidebarBtnHover,
                    pressed && styles.pressed,
                ]}
                {...({ dataSet: { feedbackButton: 'sidebar' } } as any)}
            >
                <Ionicons name="chatbubble-ellipses-outline" size={theme.iconSize.medium} color={theme.colors.textSecondary} />
                <Text style={styles.sidebarLabel} numberOfLines={1}>Feedback</Text>
            </Pressable>
        </View>
    );
});

const styles = StyleSheet.create((theme) => ({
    sidebarWrap: {
        position: 'relative',
        paddingHorizontal: theme.spacing.md,
        paddingBottom: theme.spacing.sm,
    },
    sidebarBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        borderRadius: theme.radius.md,
    },
    sidebarBtnHover: {
        backgroundColor: theme.colors.surface,
    },
    sidebarLabel: {
        fontFamily: theme.typography.family.sansMedium,
        fontSize: theme.typography.size.small,
        color: theme.colors.textSecondary,
    },
    inlineWrap: {
        position: 'relative',
        width: '100%',
        alignItems: 'center',
        paddingBottom: theme.spacing.xs,
    },
    inlineBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: theme.spacing.xs,
        borderRadius: theme.radius.md,
    },
    inlineBtnHover: {
        backgroundColor: theme.colors.surface,
    },
    inlineLabel: {
        fontFamily: theme.typography.family.sansMedium,
        fontSize: theme.typography.size.footnote,
        color: theme.colors.textSecondary,
    },
    ghostWrap: {
        position: 'relative',
        width: '100%',
        alignItems: 'center',
        paddingTop: theme.spacing.xl,
        paddingBottom: theme.spacing.sm,
    },
    ghostBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        minHeight: theme.control.iconButton.touch,
        paddingHorizontal: theme.spacing.lg,
        borderRadius: theme.radius.md,
    },
    ghostBtnHover: {
        backgroundColor: theme.colors.surface,
    },
    ghostLabel: {
        fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.small,
        color: theme.colors.textMuted,
    },
    floatingWrap: {
        position: 'absolute',
        left: theme.spacing.lg,
        bottom: theme.spacing.lg,
        zIndex: 1200,
    },
    floating: {
        width: 40,
        height: 40,
        borderRadius: theme.radius.round,
        backgroundColor: theme.colors.fab.background,
        alignItems: 'center',
        justifyContent: 'center',
        ...theme.elevation.medium,
    },
    floatingPressed: {
        backgroundColor: theme.colors.fab.backgroundPressed,
        transform: [{ scale: theme.motion.pressScale }],
    },
    pressed: {
        opacity: 0.85,
        transform: [{ scale: theme.motion.pressScale }],
    },
}));

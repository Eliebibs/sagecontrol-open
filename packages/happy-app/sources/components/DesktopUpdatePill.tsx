import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { Text } from '@/components/StyledText';
import { PressableSurface } from '@/components/PressableSurface';
import { useDesktopUpdate } from '@/hooks/useDesktopUpdate';

export function DesktopUpdatePill() {
    const { theme } = useUnistyles();
    const { updateReady, pendingBuildId, checkFailed, restartApp } = useDesktopUpdate();
    const [dismissed, setDismissed] = React.useState(false);

    React.useEffect(() => { setDismissed(false); }, [pendingBuildId]);

    if (dismissed) return null;

    if (!updateReady) {
        if (!checkFailed) return null;
        return (
            <View style={styles.wrap} pointerEvents="box-none">
                <View style={styles.pill} accessibilityLabel="Update check unavailable">
                    <Ionicons name="alert-circle-outline" size={theme.iconSize.medium - 2} color={theme.colors.textSecondary} />
                    <Text style={styles.text}>Update check unavailable — quit and reopen to update</Text>
                    <Pressable
                        onPress={() => setDismissed(true)}
                        accessibilityRole="button"
                        accessibilityLabel="Dismiss update pill"
                        hitSlop={6}
                    >
                        <Ionicons name="close" size={14} color={theme.colors.textSecondary} />
                    </Pressable>
                </View>
            </View>
        );
    }

    return (
        <View style={styles.wrap} pointerEvents="box-none">
            <View style={styles.pill} accessibilityLabel="Update ready">
                <Ionicons name="cloud-download-outline" size={theme.iconSize.medium - 2} color={theme.colors.accent} />
                <Text style={styles.text}>Update ready</Text>
                <PressableSurface
                    onPress={() => { void restartApp(); }}
                    accessibilityRole="button"
                    accessibilityLabel="Restart to update"
                    noScale
                    restColor={theme.colors.accent}
                    hoverColor={theme.colors.accentBright}
                    pressColor={theme.colors.accentPressed}
                    style={styles.action}
                >
                    <Text style={styles.actionText}>Restart</Text>
                </PressableSurface>
                <Pressable
                    onPress={() => setDismissed(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Dismiss update pill"
                    hitSlop={6}
                >
                    <Ionicons name="close" size={14} color={theme.colors.textSecondary} />
                </Pressable>
            </View>
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    wrap: {
        position: 'absolute',
        right: theme.spacing.lg,
        bottom: theme.spacing.lg,
        zIndex: 1000,
    },
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingLeft: theme.spacing.md,
        paddingRight: theme.spacing.xs,
        paddingVertical: theme.spacing.xs,
        borderRadius: theme.radius.round,
        borderWidth: 1,
        borderColor: theme.colors.accentBorder,
        backgroundColor: theme.colors.accentMuted,
        ...theme.elevation.low,
    },
    text: {
        fontFamily: theme.typography.family.sansMedium,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
        letterSpacing: theme.typography.tracking.footnote,
        color: theme.colors.accent,
    },
    action: {
        paddingHorizontal: theme.spacing.md - 2,
        paddingVertical: 3,
        borderRadius: theme.radius.round,
        overflow: 'hidden',
    },
    actionText: {
        fontSize: theme.typography.size.caption,
        lineHeight: theme.typography.lineHeight.caption,
        fontFamily: theme.typography.family.sansSemibold,
        color: theme.colors.onAccent,
    },
}));

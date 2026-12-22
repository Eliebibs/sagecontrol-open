import * as React from 'react';
import { Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Text } from '@/components/StyledText';

export function BrowserAction({ icon, label, caption, disabled = false, active = false, onPress }: {
    icon: React.ComponentProps<typeof Ionicons>['name']; label: string; caption?: string; disabled?: boolean; active?: boolean; onPress: () => void;
}) {
    const { theme } = useUnistyles();
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: active }}
        disabled={disabled} onPress={onPress}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.button, !!caption && styles.named, (active || hovered) && styles.highlight, pressed && styles.pressed]}>
        <Ionicons name={icon} size={theme.iconSize.large} color={disabled ? theme.colors.textFaint : active ? theme.colors.accent : theme.colors.textSecondary} />
        {caption ? <Text style={[styles.caption, { color: disabled ? theme.colors.textFaint : theme.colors.textSecondary }]}>{caption}</Text> : null}
    </Pressable>;
}

const styles = StyleSheet.create((theme) => ({
    button: { width: theme.browser.controlSize, height: theme.browser.controlSize, borderRadius: theme.radius.md, alignItems: 'center', justifyContent: 'center' },
    named: { width: 'auto', minWidth: theme.browser.controlSize, flexDirection: 'row', gap: theme.spacing.xs, paddingHorizontal: theme.spacing.sm },
    caption: { fontFamily: theme.typography.family.sansMedium, fontSize: theme.typography.size.small },
    highlight: { backgroundColor: theme.colors.surfacePressed },
    pressed: { backgroundColor: theme.colors.surfaceSelected, transform: [{ scale: theme.motion.pressScale }] },
}));

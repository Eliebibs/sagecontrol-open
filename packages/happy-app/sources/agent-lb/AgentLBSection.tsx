import * as React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { PressableSurface } from '@/components/PressableSurface';
import { Text } from '@/components/StyledText';
import { Modal } from '@/modal';

export function AgentLBSection() {
    const { theme } = useUnistyles();
    return (
        <PressableSurface accessibilityRole="button" accessibilityLabel="Open Agent LB"
            style={styles.row} noScale onPress={() => {
                const { AgentLBDialog } = require('./AgentLBDialog') as typeof import('./AgentLBDialog');
                Modal.show({ component: AgentLBDialog });
            }}>
            <Ionicons name="git-network-outline" size={theme.iconSize.medium} color={theme.colors.textSecondary} />
            <Text style={styles.label}>Agent LB</Text>
            <Ionicons name="open-outline" size={theme.iconSize.small} color={theme.colors.textSecondary} />
        </PressableSurface>
    );
}

const styles = StyleSheet.create((theme) => ({
    row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm,
        marginHorizontal: theme.spacing.sm, padding: theme.spacing.sm, borderRadius: theme.radius.md },
    label: { flex: 1, color: theme.colors.text, fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.small },
}));

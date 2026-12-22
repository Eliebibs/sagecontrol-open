import * as React from 'react';
import { StyleProp, Text, View, ViewStyle } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

export function MachineBadge({
    name,
    online,
    muted = false,
    style,
}: {
    name: string;
    online: boolean;
    muted?: boolean;
    style?: StyleProp<ViewStyle>;
}) {
    const { theme } = useUnistyles();
    return (
        <View style={[styles.wrap, style]}>
            <View
                style={[
                    styles.dot,
                    { backgroundColor: online ? theme.colors.agent.online : theme.colors.agent.offline },
                ]}
                accessibilityLabel={`machine-${online ? 'online' : 'offline'}`}
            />
            <Text style={[styles.name, muted && styles.nameMuted]} numberOfLines={1}>{name}</Text>
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    wrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs + 2,
        minWidth: 0,
    },
    dot: {
        width: theme.statusDot.tiny,
        height: theme.statusDot.tiny,
        borderRadius: theme.radius.round,
    },
    name: {
        fontFamily: theme.typography.family.mono,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
        color: theme.colors.textSecondary,
        flexShrink: 1,
    },
    nameMuted: {
        color: theme.colors.textMuted,
    },
}));

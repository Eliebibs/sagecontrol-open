import * as React from 'react';
import { StyleProp, Text, View, ViewStyle } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

export function Kbd({
    children,
    style,
}: {
    children: string;
    style?: StyleProp<ViewStyle>;
}) {
    return (
        <View style={[styles.key, style]}>
            <Text style={styles.text} numberOfLines={1}>{children}</Text>
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    key: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: theme.spacing.xs + 1,
        paddingVertical: 2,
        minWidth: theme.iconSize.large,
        borderRadius: theme.radius.sm,
        borderWidth: 1,
        borderColor: theme.colors.kbd.border,
        backgroundColor: theme.colors.kbd.background,
    },
    text: {
        fontFamily: theme.typography.family.mono,
        fontSize: theme.typography.size.caption,
        lineHeight: theme.typography.lineHeight.caption,
        color: theme.colors.kbd.text,
    },
}));

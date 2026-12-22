import * as React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { t } from '@/text';

interface ChatFooterProps {
    controlledByUser?: boolean;
}

export const ChatFooter = React.memo((props: ChatFooterProps) => {
    const { theme } = useUnistyles();
    return (
        <View style={styles.container}>
            {props.controlledByUser && (
                <View style={styles.warningContainer}>
                    <Ionicons
                        name="information-circle"
                        size={theme.iconSize.medium}
                        color={theme.colors.box.warning.text}
                    />
                    <Text style={styles.warningText}>
                        {t('session.terminalControlHint')}
                    </Text>
                </View>
            )}
        </View>
    );
});

const styles = StyleSheet.create((theme) => ({
    container: {
        alignItems: 'center',
        paddingTop: theme.spacing.xs,
        paddingBottom: 2,
    },
    warningContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.xs,
        backgroundColor: theme.colors.box.warning.background,
        borderRadius: theme.radius.md,
        marginHorizontal: theme.spacing.xxxl,
        marginTop: theme.spacing.xs,
    },
    warningText: {
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
        color: theme.colors.box.warning.text,
        marginLeft: theme.spacing.xs + 2,
        fontFamily: theme.typography.family.sans,
    },
}));

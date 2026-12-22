import * as React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { BrowserPaneView } from '@/browser/BrowserPaneView';
import { Text } from '@/components/StyledText';

export default React.memo(() => {
    const { theme } = useUnistyles();
    const params = useLocalSearchParams<{ tabId?: string; machineId?: string }>();
    const tabId = typeof params.tabId === 'string' ? params.tabId : '';
    const machineId = typeof params.machineId === 'string' ? params.machineId : '';

    if (!tabId || !machineId) {
        return (
            <View style={styles.empty}>
                <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>Browser route is missing its tab or machine.</Text>
            </View>
        );
    }

    return <BrowserPaneView machineId={machineId} tabId={tabId} />;
});

const styles = StyleSheet.create((theme) => ({
    empty: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: theme.spacing.xl,
        backgroundColor: theme.colors.surface,
    },
    emptyText: {
        fontSize: theme.typography.size.body,
        fontFamily: theme.typography.family.sans,
        textAlign: 'center',
    },
}));

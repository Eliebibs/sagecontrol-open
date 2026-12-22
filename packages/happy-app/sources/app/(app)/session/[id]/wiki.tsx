import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { Text } from '@/components/StyledText';
import { WikiPanel } from '@/wiki/WikiPanel';
import { useSessionWiki } from '@/wiki/wikiFacet';

export default React.memo(function SessionWikiScreen() {
    const { id: sessionId } = useLocalSearchParams<{ id: string }>();
    const wiki = useSessionWiki(sessionId!);
    const router = useRouter();
    const navigation = useNavigation();
    const { theme } = useUnistyles();

    const close = React.useCallback(() => {
        if (navigation.canGoBack()) {
            router.back();
            return;
        }
        router.replace(`/session/${encodeURIComponent(sessionId!)}`);
    }, [navigation, router, sessionId]);

    React.useLayoutEffect(() => {
        navigation.setOptions({
            headerRight: () => (
                <Pressable
                    onPress={close}
                    accessibilityRole="button"
                    accessibilityLabel="Close wiki"
                    hitSlop={10}
                    style={({ pressed }: any) => [styles.close, pressed && styles.closePressed]}
                >
                    <Ionicons name="close" size={24} color={theme.colors.header.tint} />
                </Pressable>
            ),
        });
    }, [navigation, close, theme]);

    if (!wiki) {
        return (
            <View style={styles.empty}>
                <Text style={styles.emptyText}>No wiki registered for this agent.</Text>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <WikiPanel sessionId={sessionId!} wiki={wiki} />
        </View>
    );
});

const styles = StyleSheet.create((theme) => ({
    container: {
        flex: 1,
        backgroundColor: theme.colors.surface,
    },
    empty: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.surface,
        padding: theme.spacing.xl,
    },
    emptyText: {
        fontSize: theme.typography.size.body,
        color: theme.colors.textSecondary,
        textAlign: 'center',
    },
    close: {
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.xs,
    },
    closePressed: {
        opacity: 0.6,
    },
}));

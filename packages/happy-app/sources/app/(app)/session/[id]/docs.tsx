import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { DocScreen } from '@/docs/DocScreen';

export default React.memo(function SessionDocsScreen() {
    const { id: sessionId } = useLocalSearchParams<{ id: string }>();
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
                    accessibilityLabel="Close documents"
                    hitSlop={10}
                    style={({ pressed }: any) => [styles.close, pressed && styles.closePressed]}
                >
                    <Ionicons name="close" size={24} color={theme.colors.header.tint} />
                </Pressable>
            ),
        });
    }, [navigation, close, theme]);

    return (
        <View style={styles.container}>
            <DocScreen sessionId={sessionId!} />
        </View>
    );
});

const styles = StyleSheet.create((theme) => ({
    container: {
        flex: 1,
        backgroundColor: theme.colors.surface,
    },
    close: {
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.xs,
    },
    closePressed: {
        opacity: 0.6,
    },
}));

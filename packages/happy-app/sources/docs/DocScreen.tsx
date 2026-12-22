import { Octicons } from '@expo/vector-icons';
import * as React from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { EmptyState } from '@/components/EmptyState';
import { Text } from '@/components/StyledText';
import { MarkdownView } from '@/components/markdown/MarkdownView';

import {
    docStore,
    machineForSession,
    setDocFocusHandler,
    subscribeToDoc,
    useDocContent,
    useDocSession,
    type DocMeta,
} from './docStore';

export function DocScreen({ sessionId }: { sessionId: string }) {
    const { theme } = useUnistyles();
    const machineId = machineForSession(sessionId);
    const session = useDocSession(sessionId);
    const [openId, setOpenId] = React.useState<string | undefined>(undefined);
    const document = useDocContent(sessionId, openId);

    React.useEffect(() => {
        if (!machineId) return;
        void docStore.getState().loadDocs(sessionId, machineId);
    }, [sessionId, machineId]);

    React.useEffect(() => {
        if (!machineId || !openId) return;
        void docStore.getState().openDoc(sessionId, machineId, openId);
        return subscribeToDoc(sessionId, machineId, openId);
    }, [sessionId, machineId, openId]);

    React.useEffect(() => {
        setDocFocusHandler((incomingSessionId, meta) => {
            if (incomingSessionId !== sessionId) return;
            setOpenId(meta.id);
        });
        return () => setDocFocusHandler(null);
    }, [sessionId]);

    if (!machineId) {
        return <EmptyState title="No machine" subtitle="This session has no machine to read documents from." />;
    }

    if (openId) {
        return (
            <View style={styles.container}>
                <Pressable
                    onPress={() => setOpenId(undefined)}
                    accessibilityRole="button"
                    accessibilityLabel="Back to documents"
                    style={({ pressed }) => [styles.backRow, pressed && styles.rowPressed]}
                >
                    <Octicons name="chevron-left" size={16} color={theme.colors.textSecondary} />
                    <Text style={styles.backText}>Documents</Text>
                </Pressable>
                {document.gone ? (
                    <EmptyState title="That document is gone" subtitle="It was deleted or moved while you were reading." />
                ) : document.loading && !document.content ? (
                    <View style={styles.centered}><ActivityIndicator color={theme.colors.textSecondary} /></View>
                ) : document.error ? (
                    <EmptyState title="Could not read it" subtitle={document.error} />
                ) : (
                    <ScrollView style={styles.readerScroll} contentContainerStyle={styles.readerContent}>
                        <Text style={styles.docPath}>{document.meta?.path ?? 'generated'}</Text>
                        <MarkdownView markdown={document.content ?? ''} />
                    </ScrollView>
                )}
            </View>
        );
    }

    return (
        <View style={styles.container}>
            {session.listing && !session.docs ? (
                <View style={styles.centered}><ActivityIndicator color={theme.colors.textSecondary} /></View>
            ) : session.listError ? (
                <EmptyState title="Could not list documents" subtitle={session.listError} />
            ) : !session.docs?.length ? (
                <EmptyState title="No documents" subtitle="No markdown in this project yet." />
            ) : (
                <ScrollView contentContainerStyle={styles.listContent}>
                    {session.docs.map((entry: DocMeta) => (
                        <Pressable
                            key={entry.id}
                            onPress={() => setOpenId(entry.id)}
                            accessibilityRole="button"
                            accessibilityLabel={`Open ${entry.title}`}
                            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                        >
                            <Text style={styles.rowTitle} numberOfLines={1}>{entry.title}</Text>
                            <Text style={styles.rowMeta} numberOfLines={1}>
                                {entry.ephemeral ? 'generated' : entry.path ?? ''}
                            </Text>
                        </Pressable>
                    ))}
                </ScrollView>
            )}
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    container: {
        flex: 1,
        backgroundColor: theme.colors.surface,
    },
    listContent: {
        paddingVertical: theme.spacing.sm,
    },
    row: {
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm + 2,
        gap: theme.spacing.xs / 2,
    },
    rowPressed: {
        backgroundColor: theme.colors.surfaceSelected,
    },
    rowTitle: {
        fontSize: theme.typography.size.body,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.text,
    },
    rowMeta: {
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.textSecondary,
    },
    backRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.divider,
    },
    backText: {
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textSecondary,
    },
    readerScroll: {
        flex: 1,
    },
    readerContent: {
        padding: theme.spacing.md,
        paddingBottom: theme.spacing.xl,
    },
    docPath: {
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.textSecondary,
        marginBottom: theme.spacing.md,
    },
    centered: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
}));

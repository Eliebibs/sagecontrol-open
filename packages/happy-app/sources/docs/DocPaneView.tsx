import * as React from 'react';
import { ActivityIndicator, Platform, ScrollView, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { EmptyState } from '@/components/EmptyState';
import { Text } from '@/components/StyledText';
import { MarkdownView } from '@/components/markdown/MarkdownView';

import {
    docStore,
    machineForSession,
    subscribeToDoc,
    useDocContent,
} from './docStore';
import { useDocFocusRequests } from './useDocFocusRequests';

export function DocPaneView({
    leafId,
    sessionId,
    docId,
}: {
    leafId: string;
    sessionId: string;
    docId?: string;
}) {
    const { theme } = useUnistyles();
    const machineId = machineForSession(sessionId);
    const document = useDocContent(sessionId, docId);

    useDocFocusRequests(leafId, sessionId);

    React.useEffect(() => {
        if (!machineId || !docId) return;
        void docStore.getState().openDoc(sessionId, machineId, docId);
        return subscribeToDoc(sessionId, machineId, docId);
    }, [sessionId, machineId, docId]);

    if (!machineId) {
        return (
            <View style={styles.container}>
                <EmptyState title="No machine" subtitle="This session has no machine to read documents from." />
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <View style={styles.reader}>
                {!docId ? (
                    <EmptyState title="Nothing open" subtitle="Pick a document, or ask an agent to show you one." />
                ) : document.gone ? (
                    <EmptyState title="That document is gone" subtitle="It was deleted or moved while you were reading." />
                ) : document.loading && !document.content ? (
                    <View style={styles.centered}><ActivityIndicator color={theme.colors.textSecondary} /></View>
                ) : document.error ? (
                    <EmptyState title="Could not read it" subtitle={document.error} />
                ) : (
                    <ScrollView
                        style={styles.readerScroll}
                        contentContainerStyle={styles.readerContent}
                        maintainVisibleContentPosition={
                            Platform.OS === 'web' ? undefined : { minIndexForVisible: 0 }
                        }
                    >
                        <Text style={styles.docPath}>{document.meta?.path ?? 'generated'}</Text>
                        <MarkdownView markdown={document.content ?? ''} />
                        {document.truncated ? (
                            <Text style={styles.note}>This document is long — showing the beginning.</Text>
                        ) : null}
                    </ScrollView>
                )}
            </View>
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    container: {
        flex: 1,
        flexDirection: 'row',
        backgroundColor: theme.colors.surfaceBase,
    },
    note: {
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.xs,
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textSecondary,
    },
    reader: {
        flex: 1,
    },
    readerScroll: {
        flex: 1,
    },
    readerContent: {
        padding: theme.spacing.lg,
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

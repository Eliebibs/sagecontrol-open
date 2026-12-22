import { Octicons } from '@expo/vector-icons';
import * as React from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { EmptyState } from '@/components/EmptyState';
import { SectionHeader } from '@/components/SectionHeader';
import { MarkdownView } from '@/components/markdown/MarkdownView';
import type { SessionWiki } from './wikiFacet';
import { useWikiSession, wikiStore, type WikiFileEntry } from './wikiStore';

type WikiFileNode = { kind: 'file'; name: string; path: string; entry: WikiFileEntry };
type WikiDirNode = { kind: 'dir'; name: string; path: string; children: WikiNode[] };
type WikiNode = WikiFileNode | WikiDirNode;

export function buildWikiTree(files: WikiFileEntry[]): WikiNode[] {
    const root: WikiDirNode = { kind: 'dir', name: '', path: '', children: [] };
    for (const entry of files) {
        const parts = entry.path.split('/').filter(Boolean);
        let cursor = root;
        for (let i = 0; i < parts.length - 1; i++) {
            const segment = parts[i];
            const path = cursor.path ? `${cursor.path}/${segment}` : segment;
            let child = cursor.children.find(
                (c): c is WikiDirNode => c.kind === 'dir' && c.name === segment,
            );
            if (!child) {
                child = { kind: 'dir', name: segment, path, children: [] };
                cursor.children.push(child);
            }
            cursor = child;
        }
        cursor.children.push({
            kind: 'file',
            name: parts[parts.length - 1] ?? entry.path,
            path: entry.path,
            entry,
        });
    }
    sortWikiTree(root);
    return root.children;
}

function sortWikiTree(node: WikiDirNode) {
    node.children.sort((a, b) => (a.kind !== b.kind ? (a.kind === 'dir' ? -1 : 1) : a.name.localeCompare(b.name)));
    for (const child of node.children) {
        if (child.kind === 'dir') sortWikiTree(child);
    }
}

export const WikiPanel = React.memo(function WikiPanel({
    sessionId,
    wiki,
}: {
    sessionId: string;
    wiki: SessionWiki;
}) {
    const { theme } = useUnistyles();
    const state = useWikiSession(sessionId);
    const { machineId } = wiki;

    React.useEffect(() => {
        void wikiStore.getState().loadFiles(sessionId, machineId, true);
    }, [sessionId, machineId, wiki.updatedAt]);

    const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());
    const toggleDir = React.useCallback((path: string) => {
        setCollapsed((prev) => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path);
            else next.add(path);
            return next;
        });
    }, []);

    const tree = React.useMemo(() => buildWikiTree(state.files ?? []), [state.files]);

    const openFile = React.useCallback((path: string) => {
        void wikiStore.getState().openFile(sessionId, machineId, path);
    }, [sessionId, machineId]);

    const onChangeQuery = React.useCallback((text: string) => {
        wikiStore.getState().setQuery(sessionId, machineId, text);
    }, [sessionId, machineId]);

    const searching = state.query.trim().length > 0;

    if (state.selectedPath) {
        return (
            <View style={styles.container} accessibilityLabel="Wiki panel">
                <View style={styles.readerHeader}>
                    <Pressable
                        onPress={() => wikiStore.getState().closeFile(sessionId)}
                        accessibilityRole="button"
                        accessibilityLabel="Wiki back"
                        hitSlop={6}
                        style={({ pressed, hovered }: any) => [
                            styles.iconButton,
                            (pressed || hovered) && styles.rowPressed,
                        ]}
                    >
                        <Octicons name="chevron-left" size={theme.iconSize.small} color={theme.colors.textSecondary} />
                    </Pressable>
                    <Text style={styles.readerTitle} numberOfLines={1}>{state.selectedPath}</Text>
                </View>
                <ScrollView
                    style={styles.list}
                    contentContainerStyle={styles.readerContent}
                    accessibilityLabel="Wiki reader"
                >
                    {state.reading ? (
                        <View style={styles.centered}>
                            <ActivityIndicator size="small" color={theme.colors.textSecondary} />
                        </View>
                    ) : state.readError ? (
                        <InlineError message={state.readError} />
                    ) : (
                        <>
                            {state.readTruncated ? <Note text="Truncated — file exceeds the read cap." /> : null}
                            <MarkdownView markdown={state.content ?? ''} sessionId={sessionId} />
                        </>
                    )}
                </ScrollView>
            </View>
        );
    }

    return (
        <View style={styles.container} accessibilityLabel="Wiki panel">
            <View style={styles.searchWrap}>
                <Octicons name="search" size={theme.iconSize.small} color={theme.colors.textSecondary} />
                <TextInput
                    value={state.query}
                    onChangeText={onChangeQuery}
                    placeholder="Search this wiki…"
                    placeholderTextColor={theme.colors.input.placeholder}
                    style={styles.searchInput}
                    autoCapitalize="none"
                    autoCorrect={false}
                    accessibilityLabel="Search wiki"
                />
            </View>

            <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
                {searching
                    ? <SearchResults
                        hits={state.hits}
                        searching={state.searching}
                        error={state.searchError}
                        truncated={state.searchTruncated}
                        onOpen={openFile}
                    />
                    : <FileTree
                        tree={tree}
                        listing={state.listing}
                        error={state.listError}
                        truncated={state.listTruncated}
                        collapsed={collapsed}
                        onToggleDir={toggleDir}
                        onOpen={openFile}
                    />}
            </ScrollView>

            <View style={styles.footer}>
                <Octicons name="book" size={theme.iconSize.small} color={theme.colors.textFaint} />
                <Text style={styles.footerText} numberOfLines={1}>
                    {`${wiki.agentName} · ${wiki.path}`}
                </Text>
            </View>
        </View>
    );
});

function Note({ text }: { text: string }) {
    return (
        <View style={styles.errorRow} accessibilityLabel="Wiki note">
            <Text style={styles.errorText}>{text}</Text>
        </View>
    );
}

function InlineError({ message }: { message: string }) {
    return (
        <View style={styles.errorRow} accessibilityLabel="Wiki error">
            <Text style={styles.errorText}>{message}</Text>
        </View>
    );
}

function FileTree({
    tree, listing, error, truncated, collapsed, onToggleDir, onOpen,
}: {
    tree: WikiNode[];
    listing: boolean;
    error: string | null;
    truncated: boolean;
    collapsed: Set<string>;
    onToggleDir: (path: string) => void;
    onOpen: (path: string) => void;
}) {
    const { theme } = useUnistyles();
    if (error) return <InlineError message={error} />;
    if (listing && tree.length === 0) {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="small" color={theme.colors.textSecondary} />
            </View>
        );
    }
    if (tree.length === 0) {
        return (
            <EmptyState
                octicon="book"
                title="Wiki is empty"
                subtitle="This agent has not written any pages yet."
            />
        );
    }
    return (
        <View style={styles.tree}>
            {truncated ? <Note text="Showing the first pages — this wiki hit the list cap." /> : null}
            {tree.map((node) => (
                <WikiTreeRow
                    key={node.path}
                    node={node}
                    depth={0}
                    collapsed={collapsed}
                    onToggleDir={onToggleDir}
                    onOpen={onOpen}
                />
            ))}
        </View>
    );
}

const INDENT = 10;

function WikiTreeRow({
    node, depth, collapsed, onToggleDir, onOpen,
}: {
    node: WikiNode;
    depth: number;
    collapsed: Set<string>;
    onToggleDir: (path: string) => void;
    onOpen: (path: string) => void;
}) {
    const { theme } = useUnistyles();
    if (node.kind === 'file') {
        return (
            <Pressable
                onPress={() => onOpen(node.path)}
                accessibilityRole="button"
                accessibilityLabel={`Wiki file ${node.path}`}
                style={({ pressed, hovered }: any) => [
                    styles.row,
                    { paddingLeft: theme.spacing.sm + depth * INDENT },
                    (pressed || hovered) && styles.rowPressed,
                ]}
            >
                <Octicons name="file" size={theme.iconSize.small} color={theme.colors.textSecondary} />
                <Text style={styles.rowText} numberOfLines={1}>{node.name}</Text>
            </Pressable>
        );
    }
    const isCollapsed = collapsed.has(node.path);
    return (
        <>
            <Pressable
                onPress={() => onToggleDir(node.path)}
                accessibilityRole="button"
                accessibilityLabel={`Wiki folder ${node.path}`}
                accessibilityState={{ expanded: !isCollapsed }}
                style={({ pressed, hovered }: any) => [
                    styles.row,
                    { paddingLeft: theme.spacing.sm + depth * INDENT },
                    (pressed || hovered) && styles.rowPressed,
                ]}
            >
                <Octicons
                    name={isCollapsed ? 'chevron-right' : 'chevron-down'}
                    size={theme.iconSize.small}
                    color={theme.colors.textSecondary}
                />
                <Text style={styles.rowText} numberOfLines={1}>{node.name}</Text>
            </Pressable>
            {!isCollapsed && node.children.map((child) => (
                <WikiTreeRow
                    key={child.path}
                    node={child}
                    depth={depth + 1}
                    collapsed={collapsed}
                    onToggleDir={onToggleDir}
                    onOpen={onOpen}
                />
            ))}
        </>
    );
}

function SearchResults({
    hits, searching, error, truncated, onOpen,
}: {
    hits: { path: string; line: number; text: string }[] | null;
    searching: boolean;
    error: string | null;
    truncated: boolean;
    onOpen: (path: string) => void;
}) {
    const { theme } = useUnistyles();
    if (error) return <InlineError message={error} />;
    if (hits === null) {
        return (
            <View style={styles.centered}>
                {searching ? <ActivityIndicator size="small" color={theme.colors.textSecondary} /> : null}
            </View>
        );
    }
    if (hits.length === 0) {
        return (
            <View accessibilityLabel="Wiki no hits">
                <EmptyState octicon="search" title="No matches" />
            </View>
        );
    }
    const nameHits = hits.filter((h) => h.line === 0);
    const contentHits = hits.filter((h) => h.line > 0);
    return (
        <View style={styles.tree}>
            {truncated ? <Note text="Showing the first matches — this search hit the cap." /> : null}
            {nameHits.length > 0 ? (
                <View accessibilityLabel="Wiki search section Files">
                    <SectionHeader title="Files" style={styles.searchSection} />
                </View>
            ) : null}
            {nameHits.map((hit) => (
                <Pressable
                    key={`${hit.path}:0`}
                    onPress={() => onOpen(hit.path)}
                    accessibilityRole="button"
                    accessibilityLabel={`Wiki hit ${hit.path}:0`}
                    style={({ pressed, hovered }: any) => [styles.hitRow, (pressed || hovered) && styles.rowPressed]}
                >
                    <Text style={styles.hitPath} numberOfLines={1}>{hit.path}</Text>
                </Pressable>
            ))}
            {contentHits.length > 0 ? (
                <View accessibilityLabel="Wiki search section Content">
                    <SectionHeader title="Content" style={styles.searchSection} />
                </View>
            ) : null}
            {contentHits.map((hit) => (
                <Pressable
                    key={`${hit.path}:${hit.line}`}
                    onPress={() => onOpen(hit.path)}
                    accessibilityRole="button"
                    accessibilityLabel={`Wiki hit ${hit.path}:${hit.line}`}
                    style={({ pressed, hovered }: any) => [styles.hitRow, (pressed || hovered) && styles.rowPressed]}
                >
                    <Text style={styles.hitPath} numberOfLines={1}>{`${hit.path}:${hit.line}`}</Text>
                    <Text style={styles.hitText} numberOfLines={2}>{hit.text.trim()}</Text>
                </Pressable>
            ))}
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    container: {
        flex: 1,
    },
    searchWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs + 2,
        marginHorizontal: theme.spacing.md,
        marginBottom: theme.spacing.xs + 2,
        paddingHorizontal: theme.spacing.sm + 2,
        paddingVertical: theme.spacing.xs + 2,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surface,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.divider,
    },
    searchInput: {
        flex: 1,
        padding: 0,
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.text,
        ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : null),
    },
    list: {
        flex: 1,
    },
    listContent: {
        flexGrow: 1,
        paddingBottom: theme.spacing.lg,
    },
    tree: {
        paddingHorizontal: theme.spacing.xs,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs + 2,
        paddingRight: theme.spacing.md,
        paddingVertical: theme.spacing.xs + 1,
        borderRadius: theme.radius.md,
    },
    rowPressed: {
        backgroundColor: theme.colors.surfaceSelected,
    },
    rowText: {
        flex: 1,
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.text,
    },
    hitRow: {
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: theme.spacing.xs + 2,
        borderRadius: theme.radius.md,
        gap: theme.spacing.xs / 2,
    },
    searchSection: {
        paddingHorizontal: theme.spacing.sm,
    },
    hitPath: {
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.textSecondary,
    },
    hitText: {
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.text,
    },
    readerHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs + 2,
        paddingHorizontal: theme.spacing.sm,
        paddingBottom: theme.spacing.sm,
    },
    readerTitle: {
        flex: 1,
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.monoSemibold,
        color: theme.colors.text,
    },
    readerContent: {
        paddingHorizontal: theme.spacing.md,
        paddingBottom: theme.spacing.xxl,
    },
    iconButton: {
        width: 26,
        height: 26,
        borderRadius: theme.radius.md,
        alignItems: 'center',
        justifyContent: 'center',
    },
    centered: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: theme.spacing.xxl,
        gap: theme.spacing.xs,
    },
    errorRow: {
        marginHorizontal: theme.spacing.md,
        marginTop: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surface,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.divider,
    },
    errorText: {
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textSecondary,
    },
    footer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs + 2,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.colors.divider,
    },
    footerText: {
        flex: 1,
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.textMuted,
    },
}));

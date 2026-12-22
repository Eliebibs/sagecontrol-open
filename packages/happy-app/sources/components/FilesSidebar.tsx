import * as React from 'react';
import { View, ScrollView, Platform, TextInput, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { storage, useSessionGitStatus, useSessionGitStatusFiles, useSessionProjectFiles } from '@/sync/storage';
import { getGitStatusFiles, GitFileStatus } from '@/sync/gitStatusFiles';
import { getProjectFiles, ProjectFile } from '@/sync/projectFiles';
import { FileIcon } from '@/components/FileIcon';
import { OrbitIcon, OrbitPressable, OrbitText } from '@/orbit';
import { t } from '@/text';

export type SidebarMode = 'changes' | 'allFiles' | 'sideChat' | 'wiki';

type FileNode<T = GitFileStatus> = {
    kind: 'file';
    name: string;
    path: string;
    file: T;
};

type DirNode<T = GitFileStatus> = {
    kind: 'dir';
    name: string;
    path: string;
    children: AnyTreeNode<T>[];
};

type AnyTreeNode<T = GitFileStatus> = FileNode<T> | DirNode<T>;

// Legacy alias for existing code
type TreeNode = AnyTreeNode<GitFileStatus>;

const PATH_SEPARATOR = ' / ';
const INDENT_PX = 10;

// Build a nested tree from a flat file list, then path-compress any dir chain
// where every intermediate dir has a single directory child. So a/b/c/file.ts
// where a and b each have only one dir child becomes a single "a / b / c" node.
function buildTree<T extends { fullPath: string }>(files: T[]): AnyTreeNode<T>[] {
    // De-dup files by fullPath (a file can appear in both staged and unstaged).
    const uniq = new Map<string, T>();
    for (const file of files) {
        if (!uniq.has(file.fullPath)) uniq.set(file.fullPath, file);
    }

    const root: DirNode<T> = { kind: 'dir', name: '', path: '', children: [] };

    for (const file of uniq.values()) {
        // Support both forward and back slashes (Windows paths)
        const parts = file.fullPath.split(/[/\\]/).filter(Boolean);
        let cursor = root;
        for (let i = 0; i < parts.length - 1; i++) {
            const segment = parts[i];
            const nextPath = cursor.path ? `${cursor.path}/${segment}` : segment;
            let child = cursor.children.find((c) => c.kind === 'dir' && c.name === segment) as DirNode<T> | undefined;
            if (!child) {
                child = { kind: 'dir', name: segment, path: nextPath, children: [] };
                cursor.children.push(child);
            }
            cursor = child;
        }
        const leafName = parts[parts.length - 1] ?? file.fullPath;
        cursor.children.push({
            kind: 'file',
            name: leafName,
            path: file.fullPath,
            file,
        });
    }

    sortTree(root);
    compressTree(root);
    return root.children;
}

function sortTree<T>(node: DirNode<T>) {
    node.children.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name);
    });
    for (const child of node.children) {
        if (child.kind === 'dir') sortTree(child);
    }
}

function compressTree<T>(node: DirNode<T>) {
    for (const child of node.children) {
        if (child.kind === 'dir') compressTree(child);
    }
    while (
        node !== undefined &&
        node.kind === 'dir' &&
        node.children.length === 1 &&
        node.children[0].kind === 'dir'
    ) {
        const only = node.children[0] as DirNode<T>;
        node.name = node.name ? `${node.name}${PATH_SEPARATOR}${only.name}` : only.name;
        node.path = only.path;
        node.children = only.children;
    }
}

// Depth-first walk that returns the filtered tree. A dir is kept if any of its
// descendants match; a file is kept if its path contains the query.
function filterTree<T>(nodes: AnyTreeNode<T>[], query: string): AnyTreeNode<T>[] {
    if (!query) return nodes;
    const q = query.toLowerCase();
    const result: AnyTreeNode<T>[] = [];
    for (const node of nodes) {
        if (node.kind === 'file') {
            if (node.path.toLowerCase().includes(q)) result.push(node);
        } else {
            const filteredChildren = filterTree(node.children, query);
            if (filteredChildren.length > 0) {
                result.push({ ...node, children: filteredChildren });
            }
        }
    }
    return result;
}

function collectDirPaths<T>(nodes: AnyTreeNode<T>[], acc: string[] = []): string[] {
    for (const node of nodes) {
        if (node.kind === 'dir') {
            acc.push(node.path);
            collectDirPaths(node.children, acc);
        }
    }
    return acc;
}

export const ChangesPanel = React.memo(function ChangesPanel({ sessionId, selectedPath, onFilePress }: {
    sessionId: string;
    selectedPath?: string | null;
    onFilePress?: (file: GitFileStatus) => void;
}) {
    const router = useRouter();
    const { theme } = useUnistyles();
    const gitStatusFiles = useSessionGitStatusFiles(sessionId);
    const gitStatus = useSessionGitStatus(sessionId);
    const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());

    React.useEffect(() => {
        let cancelled = false;
        const pathKey = storage.getState().getSessionPathKey(sessionId);
        if (!pathKey) return;
        (async () => {
            const result = await getGitStatusFiles(sessionId);
            if (!cancelled && result) {
                storage.getState().applyGitStatusFiles(pathKey, result);
            }
        })();
        return () => { cancelled = true; };
    }, [sessionId, gitStatus?.lastUpdatedAt]);

    const handleFilePress = React.useCallback((file: GitFileStatus) => {
        if (file.status === 'deleted') return;
        if (onFilePress) {
            onFilePress(file);
            return;
        }
        router.push(`/session/${sessionId}/file?path=${btoa(file.fullPath)}`);
    }, [router, sessionId, onFilePress]);

    const allFiles = React.useMemo(() => [
        ...(gitStatusFiles?.stagedFiles ?? []),
        ...(gitStatusFiles?.unstagedFiles ?? []),
    ], [gitStatusFiles]);
    const tree = React.useMemo(() => buildTree(allFiles), [allFiles]);
    const toggleDir = React.useCallback((path: string) => {
        setCollapsed((prev) => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path); else next.add(path);
            return next;
        });
    }, []);

    const added = gitStatus?.linesAdded ?? 0;
    const removed = gitStatus?.linesRemoved ?? 0;
    return (
        <View style={{ flex: 1 }}>
            {allFiles.length > 0 && (added > 0 || removed > 0) ? (
                <View style={{ flexDirection: 'row', gap: theme.orbit.space[2], paddingHorizontal: theme.orbit.space[3], paddingBottom: theme.orbit.space[2] }}>
                    {added > 0 ? <OrbitText variant="mono" style={{ color: theme.orbit.colors.diffAddedText }}>{`+${added}`}</OrbitText> : null}
                    {removed > 0 ? <OrbitText variant="mono" style={{ color: theme.orbit.colors.diffRemovedText }}>{`-${removed}`}</OrbitText> : null}
                </View>
            ) : null}
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: theme.orbit.space[1], paddingBottom: theme.orbit.space[4] }}>
                {allFiles.length === 0 ? (
                    <EmptyNote icon="check" title={t('files.noChangesTitle')} subtitle={t('files.noChangesSubtitle')} />
                ) : (
                    tree.map((node) => (
                        <TreeNodeRow
                            key={node.path}
                            node={node}
                            depth={0}
                            selectedPath={selectedPath ?? null}
                            collapsed={collapsed}
                            onToggleDir={toggleDir}
                            onFilePress={handleFilePress}
                        />
                    ))
                )}
            </ScrollView>
        </View>
    );
});

export function EmptyNote({ icon, title, subtitle }: { icon: 'check' | 'files' | 'doc' | 'info'; title: string; subtitle?: string }) {
    const { theme } = useUnistyles();
    return (
        <View style={{ alignItems: 'center', gap: theme.orbit.space[2], paddingVertical: theme.orbit.space[6], paddingHorizontal: theme.orbit.space[4] }}>
            <OrbitIcon name={icon} size={theme.orbit.size.icon + 6} tone="faint" />
            <OrbitText variant="body" weight="semibold" style={{ textAlign: 'center' }}>{title}</OrbitText>
            {subtitle ? <OrbitText variant="label" tone="soft" style={{ textAlign: 'center' }}>{subtitle}</OrbitText> : null}
        </View>
    );
}

export const AllFilesTab = React.memo(function AllFilesTab({
    sessionId,
    selectedPath,
    onFilePress,
}: {
    sessionId: string;
    selectedPath: string | null;
    onFilePress?: (filePath: string) => void;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const [searchQuery, setSearchQuery] = React.useState('');
    const [isLoading, setIsLoading] = React.useState(false);

    const projectFiles = useSessionProjectFiles(sessionId);
    const gitStatus = useSessionGitStatus(sessionId);
    const allFiles = projectFiles?.files ?? [];

    // Fetch project files into Zustand on mount
    React.useEffect(() => {
        let cancelled = false;
        const pathKey = storage.getState().getSessionPathKey(sessionId);
        if (!pathKey) return;

        const existing = storage.getState().pathProjectFiles[pathKey];
        setIsLoading(!existing || existing.files.length === 0);
        (async () => {
            const result = await getProjectFiles(sessionId);
            if (!cancelled) {
                storage.getState().applyProjectFiles(pathKey, result);
                setIsLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [sessionId, gitStatus?.lastUpdatedAt]);

    const tree = React.useMemo(() => buildTree(allFiles), [allFiles]);
    const filteredTree = React.useMemo(
        () => searchQuery.trim() ? filterTree(tree, searchQuery) : tree,
        [tree, searchQuery]
    );

    const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());
    const toggleDir = React.useCallback((path: string) => {
        setCollapsed((prev) => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path); else next.add(path);
            return next;
        });
    }, []);

    const handleFilePress = React.useCallback((file: ProjectFile) => {
        onFilePress?.(file.fullPath);
    }, [onFilePress]);

    return (
        <View style={{ flex: 1 }}>
            <View
                style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.orbit.space[2],
                    marginHorizontal: theme.orbit.space[3],
                    marginBottom: theme.orbit.space[2],
                    paddingHorizontal: theme.orbit.space[3],
                    height: 32,
                    borderRadius: theme.orbit.radius.control,
                    backgroundColor: c.raised,
                }}
            >
                <OrbitIcon name="search" size={theme.orbit.size.iconSmall} tone="faint" />
                <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder={t('files.searchPlaceholder')}
                    placeholderTextColor={c.inkFaint}
                    selectionColor={c.core}
                    style={[{
                        flex: 1,
                        color: c.ink,
                        fontFamily: theme.orbit.type.family.sans,
                        fontSize: theme.orbit.type.label.size,
                        paddingVertical: 0,
                    }, Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as object) : null]}
                    autoCapitalize="none"
                    autoCorrect={false}
                />
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: theme.orbit.space[1], paddingBottom: theme.orbit.space[4] }}>
                {isLoading && allFiles.length === 0 ? (
                    <View style={{ paddingVertical: theme.orbit.space[6], alignItems: 'center' }}>
                        <ActivityIndicator size="small" color={c.inkSoft} />
                    </View>
                ) : filteredTree.length === 0 ? (
                    <EmptyNote icon="files" title={searchQuery ? t('files.noFilesFound') : t('files.noFilesInProject')} />
                ) : (
                    filteredTree.map((node) => (
                        <ProjectTreeNodeRow
                            key={node.path}
                            node={node}
                            depth={0}
                            selectedPath={selectedPath}
                            collapsed={collapsed}
                            onToggleDir={toggleDir}
                            onFilePress={handleFilePress}
                        />
                    ))
                )}
            </ScrollView>
        </View>
    );
});

const ROW_HEIGHT = 28;

function TreeRow({ depth, selected, disabled, onPress, children }: {
    depth: number;
    selected?: boolean;
    disabled?: boolean;
    onPress: () => void;
    children: React.ReactNode;
}) {
    const { theme } = useUnistyles();
    return (
        <OrbitPressable
            onPress={onPress}
            disabled={disabled}
            haptic={false}
            hover={!selected}
            hoverColor={theme.orbit.colors.raised}
            style={{
                height: ROW_HEIGHT,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.orbit.space[2],
                paddingLeft: theme.orbit.space[2] + depth * INDENT_PX,
                paddingRight: theme.orbit.space[2],
                borderRadius: theme.orbit.radius.chip,
                backgroundColor: selected ? theme.orbit.colors.raisedHigh : 'transparent',
            }}
        >
            {children}
        </OrbitPressable>
    );
}

/** Tree row for project files (no status badges, clickable) */
const ProjectTreeNodeRow = React.memo(function ProjectTreeNodeRow({
    node, depth, selectedPath, collapsed, onToggleDir, onFilePress,
}: {
    node: AnyTreeNode<ProjectFile>;
    depth: number;
    selectedPath: string | null;
    collapsed: Set<string>;
    onToggleDir: (path: string) => void;
    onFilePress: (file: ProjectFile) => void;
}) {
    if (node.kind === 'dir') {
        const isCollapsed = collapsed.has(node.path);
        return (
            <View>
                <TreeRow depth={depth} onPress={() => onToggleDir(node.path)}>
                    <AnimatedChevron collapsed={isCollapsed} />
                    <OrbitText variant="label" tone="soft" numberOfLines={1}>{node.name}</OrbitText>
                </TreeRow>
                {!isCollapsed
                    ? node.children.map((child) => (
                        <ProjectTreeNodeRow
                            key={child.path}
                            node={child}
                            depth={depth + 1}
                            selectedPath={selectedPath}
                            collapsed={collapsed}
                            onToggleDir={onToggleDir}
                            onFilePress={onFilePress}
                        />
                    ))
                    : null}
            </View>
        );
    }
    return (
        <TreeRow depth={depth} selected={selectedPath === node.path} onPress={() => onFilePress(node.file)}>
            <FileIcon fileName={node.name} size={16} />
            <OrbitText variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>{node.name}</OrbitText>
        </TreeRow>
    );
});

interface TreeNodeRowProps {
    node: TreeNode;
    depth: number;
    selectedPath: string | null;
    collapsed: Set<string>;
    onToggleDir: (path: string) => void;
    onFilePress: (file: GitFileStatus) => void;
}

const TreeNodeRow = React.memo(function TreeNodeRow({ node, depth, selectedPath, collapsed, onToggleDir, onFilePress }: TreeNodeRowProps) {
    if (node.kind === 'dir') {
        const isCollapsed = collapsed.has(node.path);
        return (
            <View>
                <TreeRow depth={depth} onPress={() => onToggleDir(node.path)}>
                    <AnimatedChevron collapsed={isCollapsed} />
                    <OrbitText variant="label" tone="soft" numberOfLines={1}>{node.name}</OrbitText>
                </TreeRow>
                {!isCollapsed
                    ? node.children.map((child) => (
                        <TreeNodeRow
                            key={child.path}
                            node={child}
                            depth={depth + 1}
                            selectedPath={selectedPath}
                            collapsed={collapsed}
                            onToggleDir={onToggleDir}
                            onFilePress={onFilePress}
                        />
                    ))
                    : null}
            </View>
        );
    }

    const isDeleted = node.file.status === 'deleted';
    return (
        <TreeRow depth={depth} selected={selectedPath === node.path && !isDeleted} disabled={isDeleted} onPress={() => onFilePress(node.file)}>
            <FileIcon fileName={node.name} size={16} />
            <OrbitText
                variant="label"
                tone={isDeleted ? 'faint' : 'ink'}
                numberOfLines={1}
                style={{ flexShrink: 1, textDecorationLine: isDeleted ? 'line-through' : 'none' }}
            >
                {node.name}
            </OrbitText>
        </TreeRow>
    );
});

const AnimatedChevron = React.memo(function AnimatedChevron({ collapsed }: { collapsed: boolean }) {
    const { theme } = useUnistyles();
    const rotation = useSharedValue(collapsed ? 0 : 90);
    React.useEffect(() => {
        rotation.value = withTiming(collapsed ? 0 : 90, {
            duration: theme.orbit.motion.duration.tap,
            easing: Easing.bezier(...theme.orbit.motion.bezier.tap as unknown as [number, number, number, number]),
        });
    }, [collapsed, rotation]);
    const animatedStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));
    return (
        <Animated.View style={[{ width: 12, alignItems: 'center' }, animatedStyle]}>
            <OrbitIcon name="chevronRight" size={12} tone="faint" />
        </Animated.View>
    );
});

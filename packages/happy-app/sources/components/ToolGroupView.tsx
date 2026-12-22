import * as React from 'react';
import { View, Text } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Ionicons, Octicons } from '@expo/vector-icons';
import {
    AgentWorkGroupItem,
    ToolGroupItem,
    ToolDisplayItem,
    formatWorkDuration,
    generateGroupSummary,
    groupToolCallsForDisplay,
} from '@/hooks/useGroupedMessages';
import { MessageView } from './MessageView';
import { Metadata } from '@/sync/storageTypes';
import { layout } from './layout';
import { useElapsedTime } from '@/hooks/useElapsedTime';
import { t } from '@/text';
import { Message } from '@/sync/typesMessage';
import { getToolSummaryCategory, ToolSummaryCategory } from '@/utils/toolDisplay';
import { PressableSurface } from './PressableSurface';
import { AgentStatusDot } from './AgentStatusDot';

interface ToolGroupViewProps {
    group: ToolGroupItem;
    metadata: Metadata | null;
    sessionId: string;
    expanded: boolean;
    onToggle: () => void;
    nested?: boolean;
    hideSingleToolChildren?: boolean;
    forceCompleted?: boolean;
}

export const ToolGroupView = React.memo<ToolGroupViewProps>((props) => {
    const { group, metadata, sessionId, expanded, onToggle, nested, hideSingleToolChildren, forceCompleted } = props;
    const summary = React.useMemo(() => generateGroupSummary(group.messages), [group.messages]);
    const summaryCategory = React.useMemo(() => getGroupSummaryCategory(group.messages), [group.messages]);
    const groupDuration = React.useMemo(() => groupSpan(group.messages), [group.messages]);
    const hasRunning = !forceCompleted && group.hasRunning;
    const suppressChildren = hideSingleToolChildren && group.messages.length === 1 && group.messages[0]?.kind === 'tool-call';
    const singleToolMessage = suppressChildren && group.messages[0]?.kind === 'tool-call'
        ? group.messages[0]
        : null;
    const renderGroupMessage = React.useCallback((msg: Message) => (
        <MessageView
            key={msg.id}
            message={msg}
            metadata={metadata}
            sessionId={sessionId}
        />
    ), [metadata, sessionId]);

    const body = singleToolMessage ? (
        <View style={nested ? styles.nestedInnerContainer : styles.innerContainer}>
            <MessageView
                message={singleToolMessage}
                metadata={metadata}
                sessionId={sessionId}
            />
        </View>
    ) : (
        <View style={nested ? styles.nestedInnerContainer : styles.innerContainer}>
            <CollapseHeader
                expanded={expanded}
                hasRunning={hasRunning}
                label={summary}
                onPress={onToggle}
                category={summaryCategory}
                duration={hasRunning ? null : groupDuration}
            />
            {expanded && (
                <View style={styles.content}>
                    {group.messages.map(renderGroupMessage)}
                </View>
            )}
        </View>
    );

    if (nested) {
        return (
            <View style={styles.nestedOuterContainer}>
                {body}
            </View>
        );
    }

    return (
        <View style={styles.outerContainer}>
            {body}
        </View>
    );
});

interface AgentWorkGroupViewProps {
    group: AgentWorkGroupItem;
    metadata: Metadata | null;
    sessionId: string;
    expanded: boolean;
    onToggle: () => void;
}

export const AgentWorkGroupView = React.memo<AgentWorkGroupViewProps>((props) => {
    const { group, metadata, sessionId, expanded, onToggle } = props;
    const isCompleted = group.completedAt !== null;
    const runningElapsedSeconds = useElapsedTime(group.completedAt === null ? group.startedAt : null);
    const durationMs = group.completedAt === null
        ? runningElapsedSeconds * 1000
        : group.completedAt - group.startedAt;
    const label = t('toolGroup.workedFor', { duration: formatWorkDuration(durationMs) });
    const nestedItemsNewestFirst = React.useMemo(
        () => groupToolCallsForDisplay(group.messages, true, { groupSingleToolCalls: true }),
        [group.messages],
    );
    const nestedItems = React.useMemo(
        () => [...nestedItemsNewestFirst].reverse(),
        [nestedItemsNewestFirst],
    );

    const [collapsedToolGroups, setCollapsedToolGroups] = React.useState<Set<string>>(() => {
        const initial = new Set<string>();
        for (const item of nestedItemsNewestFirst) {
            if (item.type === 'tool-group' && !item.hasPendingPermission) {
                initial.add(item.id);
            }
        }
        return initial;
    });
    const manuallyCollapsedToolGroupsRef = React.useRef<Set<string>>(new Set());

    React.useEffect(() => {
        setCollapsedToolGroups((prev) => {
            let changed = false;
            const next = new Set(prev);
            for (const item of nestedItemsNewestFirst) {
                if (item.type !== 'tool-group') {
                    continue;
                }
                if (item.hasPendingPermission && next.has(item.id) && !manuallyCollapsedToolGroupsRef.current.has(item.id)) {
                    next.delete(item.id);
                    changed = true;
                    continue;
                }
                if (!item.hasPendingPermission && !next.has(item.id)) {
                    next.add(item.id);
                    changed = true;
                }
            }
            return changed ? next : prev;
        });
    }, [nestedItemsNewestFirst]);

    const handleToggleNestedGroup = React.useCallback((groupId: string) => {
        setCollapsedToolGroups((prev) => {
            const next = new Set(prev);
            if (next.has(groupId)) {
                next.delete(groupId);
                manuallyCollapsedToolGroupsRef.current.delete(groupId);
            } else {
                next.add(groupId);
                manuallyCollapsedToolGroupsRef.current.add(groupId);
            }
            return next;
        });
    }, []);

    const renderNestedItem = React.useCallback((item: ToolDisplayItem) => {
        if (item.type === 'tool-group') {
            return (
                <ToolGroupView
                    key={item.id}
                    group={item}
                    metadata={metadata}
                    sessionId={sessionId}
                    expanded={!collapsedToolGroups.has(item.id)}
                    onToggle={() => handleToggleNestedGroup(item.id)}
                    nested
                    hideSingleToolChildren
                    forceCompleted={isCompleted}
                />
            );
        }
        return (
            <MessageView
                key={item.id}
                message={item.message}
                metadata={metadata}
                sessionId={sessionId}
            />
        );
    }, [collapsedToolGroups, handleToggleNestedGroup, metadata, sessionId, isCompleted]);

    return (
        <View style={styles.outerContainer}>
            <View style={styles.innerContainer}>
                <CollapseHeader
                    expanded={expanded}
                    hasRunning={!isCompleted && group.hasRunning}
                    label={label}
                    onPress={onToggle}
                />
                {expanded && (
                    <View style={styles.content}>
                        {nestedItems.map(renderNestedItem)}
                    </View>
                )}
            </View>
        </View>
    );
});

function CollapseHeader(props: {
    expanded: boolean;
    hasRunning: boolean;
    label: string;
    onPress: () => void;
    category?: ToolSummaryCategory | null;
    duration?: string | null;
    disabled?: boolean;
}) {
    const { theme } = useUnistyles();
    const content = (
        <>
            <View style={styles.headerIcon}>
                {props.hasRunning ? (
                    <AgentStatusDot kind="working" labelPrefix="toolgroup" />
                ) : (
                    <Ionicons
                        name={props.expanded ? 'chevron-down' : 'chevron-forward'}
                        size={theme.iconSize.small}
                        color={theme.colors.textMuted}
                    />
                )}
            </View>
            {props.category ? (
                <View style={styles.headerIcon}>
                    <ToolSummaryIcon category={props.category} color={theme.colors.textMuted} />
                </View>
            ) : null}
            <Text style={styles.summaryText} numberOfLines={1}>
                {props.label}
            </Text>
            {props.duration ? (
                <Text style={styles.summaryDuration}>{props.duration}</Text>
            ) : null}
        </>
    );

    if (props.disabled) {
        return (
            <View style={styles.header}>
                {content}
            </View>
        );
    }

    return (
        <PressableSurface
            onPress={props.onPress}
            noScale
            style={styles.header}
            accessibilityRole="button"
            accessibilityState={{ expanded: props.expanded }}
        >
            {content}
        </PressableSurface>
    );
}

function ToolSummaryIcon(props: {
    category: ToolSummaryCategory;
    color: string;
    size?: number;
}) {
    const size = props.size ?? 12;
    switch (props.category) {
        case 'terminal':
            return <Octicons name="terminal" size={size} color={props.color} />;
        case 'edit':
            return <Octicons name="file-diff" size={size} color={props.color} />;
        case 'read':
            return <Octicons name="eye" size={size} color={props.color} />;
        case 'search':
            return <Octicons name="search" size={size} color={props.color} />;
        case 'web':
            return <Octicons name="globe" size={size} color={props.color} />;
        case 'task':
            return <Octicons name="rocket" size={size} color={props.color} />;
        default:
            return <Octicons name="gear" size={size} color={props.color} />;
    }
}

function groupSpan(messages: Message[]): string | null {
    let start: number | null = null;
    let end: number | null = null;
    for (const message of messages) {
        if (message.kind !== 'tool-call') continue;
        const s = message.tool.startedAt ?? message.tool.createdAt;
        const e = message.tool.completedAt;
        if (s != null) start = start === null ? s : Math.min(start, s);
        if (e != null) end = end === null ? e : Math.max(end, e);
    }
    if (start === null || end === null || end <= start) return null;
    return formatWorkDuration(end - start);
}

function getGroupSummaryCategory(messages: Message[]): ToolSummaryCategory | null {
    const categories = new Set<ToolSummaryCategory>();
    for (const message of messages) {
        if (message.kind === 'tool-call') {
            categories.add(getToolSummaryCategory(message.tool.name));
        }
    }
    if (categories.size === 1) {
        return categories.values().next().value ?? null;
    }
    return categories.size > 1 ? 'other' : null;
}

const styles = StyleSheet.create((theme) => ({
    outerContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
    },
    innerContainer: {
        flexGrow: 1,
        flexBasis: 0,
        minWidth: 0,
        maxWidth: layout.maxWidth,
        marginVertical: theme.spacing.xs,
        overflow: 'hidden',
    },
    nestedOuterContainer: {
        overflow: 'hidden',
    },
    nestedInnerContainer: {
        minWidth: 0,
        overflow: 'hidden',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        alignSelf: 'stretch',
        marginHorizontal: theme.spacing.lg,
        minHeight: 28,
        paddingVertical: theme.spacing.xs,
        paddingHorizontal: theme.spacing.xs,
        borderRadius: theme.radius.md,
    },
    headerIcon: {
        width: theme.iconSize.medium,
        height: 18,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    summaryText: {
        flex: 1,
        minWidth: 0,
        fontFamily: theme.typography.family.mono,
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        color: theme.colors.textSecondary,
    },
    summaryDuration: {
        flexShrink: 0,
        fontFamily: theme.typography.family.mono,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
        color: theme.colors.textMuted,
        textAlign: 'right',
    },
    content: {
        marginTop: theme.spacing.xs + 2,
        gap: 2,
    },
}));

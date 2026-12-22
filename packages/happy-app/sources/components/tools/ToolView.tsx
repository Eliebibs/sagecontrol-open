import * as React from 'react';
import { Text, View, ActivityIndicator, Platform } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Ionicons, Octicons } from '@expo/vector-icons';
import { getToolViewComponent } from './views/_all';
import { Message, ToolCall } from '@/sync/typesMessage';
import { CodeView } from '../CodeView';
import { ToolSectionView } from './ToolSectionView';
import { useElapsedTime } from '@/hooks/useElapsedTime';
import { ToolError } from './ToolError';
import { knownTools } from '@/components/tools/knownTools';
import { Metadata } from '@/sync/storageTypes';
import { PermissionFooter } from './PermissionFooter';
import { parseToolUseError } from '@/utils/toolErrorParser';
import { t } from '@/text';
import { formatMCPTitle, getToolActivityLabel, getToolSummaryCategory, shouldRenderToolCardHeader, ToolSummaryCategory } from '@/utils/toolDisplay';
import { PressableSurface } from '../PressableSurface';
import { AgentStatusDot } from '../AgentStatusDot';

interface ToolViewProps {
    metadata: Metadata | null;
    tool: ToolCall;
    messages?: Message[];
    onPress?: () => void;
    sessionId?: string;
    messageId?: string;
}

function ToolRowIcon({ category, toolName, color, size }: {
    category: ToolSummaryCategory;
    toolName: string;
    color: string;
    size: number;
}) {
    if (toolName.startsWith('mcp__')) {
        return <Octicons name="plug" size={size} color={color} />;
    }
    switch (category) {
        case 'terminal':
            return <Octicons name="terminal" size={size} color={color} />;
        case 'edit':
            return <Octicons name="file-diff" size={size} color={color} />;
        case 'read':
            return <Octicons name="eye" size={size} color={color} />;
        case 'search':
            return <Octicons name="search" size={size} color={color} />;
        case 'web':
            return <Octicons name="globe" size={size} color={color} />;
        case 'task':
            return <Octicons name="rocket" size={size} color={color} />;
        default:
            return <Octicons name="gear" size={size} color={color} />;
    }
}

function formatToolDuration(tool: ToolCall): string | null {
    const start = tool.startedAt ?? tool.createdAt;
    const end = tool.completedAt;
    if (!start || !end || end <= start) return null;
    const seconds = (end - start) / 1000;
    if (seconds < 10) return `${seconds.toFixed(1)}s`;
    if (seconds < 60) return `${Math.round(seconds)}s`;
    const minutes = Math.floor(seconds / 60);
    const rest = Math.round(seconds % 60);
    return `${minutes}m${rest.toString().padStart(2, '0')}s`;
}

export const ToolView = React.memo<ToolViewProps>((props) => {
    const { tool, sessionId } = props;
    const { theme } = useUnistyles();

    let knownTool = knownTools[tool.name as keyof typeof knownTools] as any;

    // Internal Claude Code tools (e.g. ToolSearch) are completely hidden from the UI
    if (knownTool?.hidden) {
        return null;
    }

    let hideDefaultError = false;
    if (knownTool && typeof knownTool.hideDefaultError === 'boolean') {
        hideDefaultError = knownTool.hideDefaultError;
    }

    let isToolUseError = false;
    if (tool.state === 'error' && tool.result && parseToolUseError(tool.result).isToolUseError) {
        isToolUseError = true;
        hideDefaultError = true;
    }

    const hasPendingPermission = tool.permission?.status === 'pending';
    const isDeniedOrCanceled = tool.permission
        && (tool.permission.status === 'denied' || tool.permission.status === 'canceled');

    const [manuallyToggled, setManuallyToggled] = React.useState<boolean | null>(null);
    const expanded = manuallyToggled ?? hasPendingPermission;
    React.useEffect(() => {
        if (hasPendingPermission) {
            setManuallyToggled(null);
        }
    }, [hasPendingPermission]);

    const handleRowPress = React.useCallback(() => {
        setManuallyToggled((prev) => !(prev ?? hasPendingPermission));
    }, [hasPendingPermission]);

    let label = getToolActivityLabel(tool);
    if (tool.name.startsWith('mcp__')) {
        label = formatMCPTitle(tool.name);
    }
    const category = getToolSummaryCategory(tool.name);
    const running = tool.state === 'running';
    const duration = tool.state === 'completed' ? formatToolDuration(tool) : null;

    let statusIcon: React.ReactNode = null;
    if (isDeniedOrCanceled || isToolUseError) {
        statusIcon = <Ionicons name="remove-circle-outline" size={theme.iconSize.medium} color={theme.colors.textMuted} />;
    } else if (tool.state === 'error') {
        statusIcon = <Ionicons name="alert-circle-outline" size={theme.iconSize.medium} color={theme.colors.warning} />;
    }

    const isInlineCodexPatch = Platform.OS === 'web' && tool.name === 'CodexPatch';
    const renderRow = shouldRenderToolCardHeader(tool.name, Platform.OS);
    const renderPermissionFooter = () => (
        tool.permission && sessionId && tool.name !== 'AskUserQuestion'
            ? <PermissionFooter permission={tool.permission} sessionId={sessionId} toolName={tool.name} toolInput={tool.input} metadata={props.metadata} />
            : null
    );

    const renderExpandedBody = () => {
        const SpecificToolView = getToolViewComponent(tool.name);
        if (SpecificToolView) {
            return (
                <View style={styles.body}>
                    <SpecificToolView
                        tool={tool}
                        metadata={props.metadata}
                        messages={props.messages ?? []}
                        sessionId={sessionId}
                        permissionFooter={isInlineCodexPatch ? renderPermissionFooter() : undefined}
                    />
                    {tool.state === 'error' && tool.result && !isDeniedOrCanceled && !hideDefaultError && (
                        <ToolError message={String(tool.result)} />
                    )}
                </View>
            );
        }

        if (tool.state === 'error' && tool.result && !isDeniedOrCanceled && !isToolUseError) {
            return (
                <View style={styles.body}>
                    <ToolError message={String(tool.result)} />
                </View>
            );
        }

        return (
            <View style={styles.body}>
                {tool.input && (
                    <ToolSectionView title={t('toolView.input')}>
                        <CodeView code={JSON.stringify(tool.input, null, 2)} />
                    </ToolSectionView>
                )}
                {tool.state === 'completed' && tool.result && (
                    <ToolSectionView title={t('toolView.output')}>
                        <CodeView
                            code={typeof tool.result === 'string' ? tool.result : JSON.stringify(tool.result, null, 2)}
                        />
                    </ToolSectionView>
                )}
            </View>
        );
    };

    if (!renderRow) {
        return (
            <View style={styles.inlineContainer}>
                {renderExpandedBody()}
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <PressableSurface
                onPress={handleRowPress}
                noScale
                style={styles.row}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
            >
                <View style={styles.rowIcon}>
                    {running ? (
                        <AgentStatusDot kind="working" labelPrefix="tool" />
                    ) : (
                        <ToolRowIcon
                            category={category}
                            toolName={tool.name}
                            color={theme.colors.textMuted}
                            size={theme.iconSize.medium}
                        />
                    )}
                </View>
                <Text style={styles.rowLabel} numberOfLines={1}>
                    {label}
                </Text>
                {running ? (
                    <ElapsedView from={tool.startedAt ?? tool.createdAt} />
                ) : duration ? (
                    <Text style={styles.rowDuration}>{duration}</Text>
                ) : null}
                {statusIcon}
            </PressableSurface>

            {expanded && (
                <View style={styles.expandedContainer}>
                    {renderExpandedBody()}
                </View>
            )}

            {/* Permission footer - always renders when permission exists to maintain consistent height */}
            {/* AskUserQuestion has its own Submit button UI - no permission footer needed */}
            {!isInlineCodexPatch ? renderPermissionFooter() : null}
        </View>
    );
});

function ElapsedView(props: { from: number }) {
    const { from } = props;
    const elapsed = useElapsedTime(from);
    return <Text style={styles.rowDuration}>{elapsed.toFixed(0)}s</Text>;
}

const styles = StyleSheet.create((theme) => ({
    container: {
        marginVertical: 1,
        overflow: 'hidden',
    },
    inlineContainer: {
        backgroundColor: 'transparent',
        marginVertical: 1,
        overflow: 'visible',
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm + 2,
        minHeight: 28,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 3,
        borderRadius: theme.radius.md,
    },
    rowIcon: {
        width: theme.iconSize.large,
        height: theme.iconSize.large,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    rowLabel: {
        flex: 1,
        minWidth: 0,
        fontFamily: theme.typography.family.mono,
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        color: theme.colors.textSecondary,
    },
    rowDuration: {
        flexShrink: 0,
        fontFamily: theme.typography.family.mono,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
        color: theme.colors.textMuted,
        textAlign: 'right',
    },
    expandedContainer: {
        marginTop: 2,
        marginBottom: theme.spacing.xs,
        backgroundColor: theme.colors.groupped.background,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.colors.divider,
        borderRadius: theme.radius.md,
        overflow: 'hidden',
    },
    body: {
        paddingHorizontal: theme.spacing.md,
        paddingTop: theme.spacing.sm,
        paddingBottom: theme.spacing.xs,
        overflow: 'visible',
    },
}));

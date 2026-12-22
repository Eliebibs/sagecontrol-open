import React, { useCallback } from 'react';
import { View, Text, Platform } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Item } from '@/components/Item';
import { ItemGroup } from '@/components/ItemGroup';
import { ItemList } from '@/components/ItemList';
import { AgentStatusDot, type AgentStatusDotKind } from '@/components/AgentStatusDot';
import { useSession, useIsDataReady } from '@/sync/storage';
import { getSessionName, useSessionStatus, formatOSPlatform, formatPathRelativeToHome, getResumeCommand } from '@/utils/sessionUtils';
import * as Clipboard from 'expo-clipboard';
import { Modal } from '@/modal';
import { sessionArchive, sessionKill, sessionDelete } from '@/sync/ops';
import { maybeCleanupWorktree } from '@/hooks/useWorktreeCleanup';
import { useUnistyles, StyleSheet } from 'react-native-unistyles';
import { layout } from '@/components/layout';
import { t } from '@/text';
import { isVersionSupported, MINIMUM_CLI_VERSION } from '@/utils/versionUtils';
import { CodeView } from '@/components/CodeView';
import { Session } from '@/sync/storageTypes';
import { useHappyAction } from '@/hooks/useHappyAction';
import { useSessionQuickActions } from '@/hooks/useSessionQuickActions';
import { copySessionMetadataToClipboard, copySessionMetadataAndLogsToClipboard } from '@/utils/copySessionMetadataToClipboard';
import { HappyError } from '@/utils/errors';
import { getRigIdentity, isRigMetadata } from '@/sync/rig';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';

const stylesheet = StyleSheet.create((theme) => ({
    header: {
        maxWidth: layout.maxWidth,
        alignSelf: 'center',
        width: '100%',
        paddingHorizontal: theme.spacing.lg,
        paddingTop: theme.spacing.xxl,
        paddingBottom: theme.spacing.sm,
        gap: theme.spacing.sm,
    },
    headerName: {
        fontFamily: theme.typography.family.sansSemibold,
        fontSize: theme.typography.size.title2,
        lineHeight: theme.typography.lineHeight.title2,
        letterSpacing: theme.typography.tracking.title2,
        color: theme.colors.text,
    },
    headerStatusRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
    },
    headerStatusText: {
        fontFamily: theme.typography.family.sansMedium,
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        color: theme.colors.textSecondary,
    },
    idleDot: {
        width: 8,
        height: 8,
        borderRadius: theme.radius.round,
        backgroundColor: theme.colors.agent.idle,
    },
    offlineDot: {
        backgroundColor: theme.colors.agent.offline,
    },
    mono: {
        fontFamily: theme.typography.family.mono,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
    },
    rawJsonWrap: {
        marginHorizontal: theme.spacing.lg,
        marginBottom: theme.spacing.md,
    },
    stateWrap: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.spacing.sm,
        paddingHorizontal: theme.spacing.xxxl,
    },
    stateTitle: {
        fontFamily: theme.typography.family.sansSemibold,
        fontSize: theme.typography.size.title3,
        color: theme.colors.text,
        textAlign: 'center',
    },
    stateSubtitle: {
        fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        color: theme.colors.textSecondary,
        textAlign: 'center',
    },
}));

function formatSandboxMetadata(sandbox: unknown, homeDir?: string): string {
    if (sandbox === null || sandbox === undefined) {
        return 'Disabled';
    }

    if (typeof sandbox === 'string') {
        return sandbox;
    }

    if (typeof sandbox !== 'object') {
        return String(sandbox);
    }

    const value = sandbox as Record<string, unknown>;
    if (value.enabled === false) {
        return 'Disabled';
    }

    const parts: string[] = ['Enabled'];
    const isolation = typeof value.sessionIsolation === 'string' ? value.sessionIsolation : undefined;
    const networkMode = typeof value.networkMode === 'string' ? value.networkMode : undefined;
    const workspaceRoot = typeof value.workspaceRoot === 'string' ? value.workspaceRoot : undefined;

    if (isolation) {
        parts.push(`isolation=${isolation}`);
    }
    if (networkMode) {
        parts.push(`network=${networkMode}`);
    }
    if (workspaceRoot) {
        parts.push(`workspace=${formatPathRelativeToHome(workspaceRoot, homeDir)}`);
    }

    return parts.join(' | ');
}

function formatDangerouslySkipPermissionsMetadata(
    value: unknown,
    flavor: string | null | undefined,
    permissionMode: Session['permissionMode'],
    sandbox: unknown,
): string {
    if (typeof value === 'boolean') {
        return value ? 'Enabled' : 'Disabled';
    }

    if (permissionMode === 'bypassPermissions' || permissionMode === 'yolo') {
        return 'Enabled';
    }

    if (flavor === 'claude' && sandbox && typeof sandbox === 'object') {
        const sandboxValue = sandbox as Record<string, unknown>;
        if (sandboxValue.enabled === true) {
            return 'Enabled';
        }
    }

    return 'Unknown';
}

function HeaderStatusDot({ session, isConnected }: { session: Session; isConnected: boolean }) {
    const styles = stylesheet;
    if (isConnected && session.thinking) {
        return <AgentStatusDot kind={'working' as AgentStatusDotKind} labelPrefix="session-info-status" />;
    }
    return (
        <View
            style={[styles.idleDot, !isConnected && styles.offlineDot]}
            accessibilityLabel={`session-info-status-${isConnected ? 'idle' : 'offline'}`}
        />
    );
}

function SessionInfoContent({ session }: { session: Session }) {
    const { theme } = useUnistyles();
    const styles = stylesheet;
    const router = useRouter();
    const devModeEnabled = __DEV__;
    const sessionName = getSessionName(session);
    const sessionStatus = useSessionStatus(session);
    const {
        canFork,
        forking,
        forkSession,
        openDuplicateSheet,
        resumeSession,
    } = useSessionQuickActions(session);

    // Check if CLI version is outdated
    const isCliOutdated = session.metadata?.version && !isVersionSupported(session.metadata.version, MINIMUM_CLI_VERSION);

    const handleCopySessionId = useCallback(async () => {
        if (!session) return;
        try {
            await Clipboard.setStringAsync(session.id);
            Modal.alert(t('common.success'), t('sessionInfo.happySessionIdCopied'));
        } catch (error) {
            Modal.alert(t('common.error'), t('sessionInfo.failedToCopySessionId'));
        }
    }, [session]);

    const handleCopyMetadata = useCallback(() => {
        void copySessionMetadataToClipboard(session);
    }, [session]);

    const handleCopyMetadataAndLogs = useCallback(() => {
        void copySessionMetadataAndLogsToClipboard(session);
    }, [session]);

    // Use HappyAction for archiving - it handles errors automatically
    const [archivingSession, performArchive] = useHappyAction(async () => {
        // Prompt for worktree cleanup before killing (needs an active machine connection)
        await maybeCleanupWorktree(session.id, session.metadata?.path, session.metadata?.machineId);

        // Try to kill the CLI process; if it's already dead, force-archive via server
        const killResult = await sessionKill(session.id);
        if (!killResult.success) {
            await sessionArchive(session.id);
        }
        // Success - navigate back
        router.back();
        router.back();
    });

    const handleArchiveSession = useCallback(() => {
        performArchive();
    }, [performArchive]);

    // Use HappyAction for deletion - kills session first if needed, then deletes
    const [deletingSession, performDelete] = useHappyAction(async () => {
        // Prompt for worktree cleanup before killing (needs an active machine connection)
        await maybeCleanupWorktree(session.id, session.metadata?.path, session.metadata?.machineId);

        // Navigate back optimistically
        router.back();
        router.back();

        // Kill session first if it's still active (best-effort)
        if (sessionStatus.isConnected || session.active) {
            await sessionKill(session.id).catch(() => {});
        }

        const result = await sessionDelete(session.id);
        if (!result.success) {
            throw new HappyError(result.message || t('sessionInfo.failedToDeleteSession'), false);
        }
    });

    const handleDeleteSession = useCallback(() => {
        Modal.alert(
            t('sessionInfo.deleteSession'),
            t('sessionInfo.deleteSessionWarning'),
            [
                { text: t('common.cancel'), style: 'cancel' },
                {
                    text: t('sessionInfo.deleteSession'),
                    style: 'destructive',
                    onPress: performDelete
                }
            ]
        );
    }, [performDelete]);

    const formatDate = useCallback((timestamp: number) => {
        return new Date(timestamp).toLocaleString();
    }, []);

    const handleCopyUpdateCommand = useCallback(async () => {
        const updateCommand = 'npm install -g happy@latest';
        try {
            await Clipboard.setStringAsync(updateCommand);
            Modal.alert(t('common.success'), updateCommand);
        } catch (error) {
            Modal.alert(t('common.error'), t('common.error'));
        }
    }, []);

    return (
        <>
            <ItemList>
                <View style={styles.header}>
                    <Text style={styles.headerName} numberOfLines={2}>
                        {sessionName}
                    </Text>
                    <View style={styles.headerStatusRow}>
                        <HeaderStatusDot session={session} isConnected={sessionStatus.isConnected} />
                        <Text style={styles.headerStatusText}>
                            {sessionStatus.statusText}
                        </Text>
                    </View>
                </View>

                {/* CLI Version Warning */}
                {isCliOutdated && (
                    <ItemGroup>
                        <Item
                            title={t('sessionInfo.cliVersionOutdated')}
                            subtitle={t('sessionInfo.updateCliInstructions')}
                            icon={<Ionicons name="warning-outline" />}
                            showChevron={false}
                            onPress={handleCopyUpdateCommand}
                        />
                    </ItemGroup>
                )}

                {/* Session Details */}
                <ItemGroup>
                    <Item
                        title={t('sessionInfo.happySessionId')}
                        subtitle={`${session.id.substring(0, 8)}...${session.id.substring(session.id.length - 8)}`}
                        subtitleStyle={styles.mono}
                        icon={<Ionicons name="finger-print-outline" />}
                        onPress={handleCopySessionId}
                    />
                    {session.metadata?.claudeSessionId && (
                        <Item
                            title={t('sessionInfo.claudeCodeSessionId')}
                            subtitle={`${session.metadata.claudeSessionId.substring(0, 8)}...${session.metadata.claudeSessionId.substring(session.metadata.claudeSessionId.length - 8)}`}
                            subtitleStyle={styles.mono}
                            icon={<Ionicons name="code-outline" />}
                            onPress={async () => {
                                try {
                                    await Clipboard.setStringAsync(session.metadata!.claudeSessionId!);
                                    Modal.alert(t('common.success'), t('sessionInfo.claudeCodeSessionIdCopied'));
                                } catch (error) {
                                    Modal.alert(t('common.error'), t('sessionInfo.failedToCopyClaudeCodeSessionId'));
                                }
                            }}
                        />
                    )}
                    {session.metadata?.codexThreadId && (
                        <Item
                            title={t('sessionInfo.codexThreadId')}
                            subtitle={`${session.metadata.codexThreadId.substring(0, 8)}...${session.metadata.codexThreadId.substring(session.metadata.codexThreadId.length - 8)}`}
                            subtitleStyle={styles.mono}
                            icon={<Ionicons name="terminal-outline" />}
                            onPress={async () => {
                                try {
                                    await Clipboard.setStringAsync(session.metadata!.codexThreadId!);
                                    Modal.alert(t('common.success'), t('sessionInfo.codexThreadIdCopied'));
                                } catch (error) {
                                    Modal.alert(t('common.error'), t('sessionInfo.failedToCopyCodexThreadId'));
                                }
                            }}
                        />
                    )}
                    {/* Resume command — shown for disconnected sessions with a backend session ID */}
                    {/* TODO: migrate to `happy resume <happy-session-id>` once it works without happy-agent auth */}
                    {!sessionStatus.isConnected && getResumeCommand(session) && (
                        <CopyableItem
                            title="Resume Command"
                            subtitle={getResumeCommand(session)!}
                            subtitleStyle={styles.mono}
                            icon={<Ionicons name="play-circle-outline" />}
                            copyText={getResumeCommand(session)!}
                        />
                    )}
                    <Item
                        title={t('sessionInfo.connectionStatus')}
                        detail={sessionStatus.isConnected ? t('status.online') : t('status.offline')}
                        icon={<Ionicons name="pulse-outline" />}
                        showChevron={false}
                    />
                    <Item
                        title={t('sessionInfo.created')}
                        subtitle={formatDate(session.createdAt)}
                        icon={<Ionicons name="calendar-outline" />}
                        showChevron={false}
                    />
                    <Item
                        title={t('sessionInfo.lastUpdated')}
                        subtitle={formatDate(session.updatedAt)}
                        icon={<Ionicons name="time-outline" />}
                        showChevron={false}
                    />
                    <Item
                        title={t('sessionInfo.sequence')}
                        detail={session.seq.toString()}
                        icon={<Ionicons name="git-commit-outline" />}
                        showChevron={false}
                    />
                </ItemGroup>

                {/* Quick Actions */}
                <ItemGroup title={t('sessionInfo.quickActions')}>
                    {session.metadata?.machineId && (
                        <Item
                            title={t('sessionInfo.viewMachine')}
                            subtitle={t('sessionInfo.viewMachineSubtitle')}
                            icon={<Ionicons name="server-outline" />}
                            onPress={() => router.push(`/machine/${session.metadata?.machineId}`)}
                        />
                    )}
                    {canFork && (
                        <Item
                            title={t('session.forkAction')}
                            subtitle={t('session.forkSubtitle')}
                            icon={<Ionicons name="git-branch-outline" />}
                            onPress={forkSession}
                            loading={forking}
                        />
                    )}
                    {canFork && (
                        <Item
                            title={t('session.duplicateAction')}
                            subtitle={t('session.duplicateSubtitle')}
                            icon={<Ionicons name="time-outline" />}
                            onPress={openDuplicateSheet}
                        />
                    )}
                    {session.metadata?.parentSessionId && (
                        <Item
                            title={t('session.forkedFromLabel')}
                            subtitle={t('session.forkedFromSubtitle')}
                            icon={<Ionicons name="return-up-back-outline" />}
                            onPress={() => navigateToWorkspaceSession(router, session.metadata!.parentSessionId!)}
                        />
                    )}
                </ItemGroup>

                <ItemGroup title={t('sessionInfo.dangerZone')}>
                    <Item
                        title={t('sessionInfo.archiveSession')}
                        subtitle={t('sessionInfo.archiveSessionSubtitle')}
                        icon={<Ionicons name="archive-outline" />}
                        destructive
                        loading={archivingSession}
                        onPress={handleArchiveSession}
                    />
                    <Item
                        title={t('sessionInfo.deleteSession')}
                        subtitle={t('sessionInfo.deleteSessionSubtitle')}
                        icon={<Ionicons name="trash-outline" />}
                        destructive
                        loading={deletingSession}
                        onPress={handleDeleteSession}
                    />
                </ItemGroup>

                {/* Metadata */}
                {session.metadata && (
                    <ItemGroup title={t('sessionInfo.metadata')}>
                        <Item
                            title={t('sessionInfo.host')}
                            subtitle={session.metadata.host}
                            subtitleStyle={styles.mono}
                            icon={<Ionicons name="desktop-outline" />}
                            showChevron={false}
                        />
                        <Item
                            title={t('sessionInfo.path')}
                            subtitle={formatPathRelativeToHome(session.metadata.path, session.metadata.homeDir)}
                            subtitleStyle={styles.mono}
                            icon={<Ionicons name="folder-outline" />}
                            showChevron={false}
                        />
                        {session.metadata.version && (
                            <Item
                                title={t('sessionInfo.cliVersion')}
                                subtitle={session.metadata.version}
                                subtitleStyle={styles.mono}
                                detail={isCliOutdated ? '⚠️' : undefined}
                                icon={<Ionicons name="git-branch-outline" />}
                                showChevron={false}
                            />
                        )}
                        {session.metadata.os && (
                            <Item
                                title={t('sessionInfo.operatingSystem')}
                                subtitle={formatOSPlatform(session.metadata.os)}
                                icon={<Ionicons name="hardware-chip-outline" />}
                                showChevron={false}
                            />
                        )}
                        {isRigMetadata(session.metadata) && (
                            <Item
                                title="Client"
                                subtitle={`${session.metadata.client?.name ?? 'Rig'}${session.metadata.client?.version ? ` ${session.metadata.client.version}` : ''}`}
                                icon={<Ionicons name="terminal-outline" />}
                                showChevron={false}
                            />
                        )}
                        <Item
                            title={t('sessionInfo.aiProvider')}
                            subtitle={(() => {
                                const rigIdentity = getRigIdentity(session.metadata);
                                if (rigIdentity) return rigIdentity.providerName;
                                const flavor = session.metadata.flavor || 'claude';
                                if (flavor === 'claude') return 'Claude';
                                if (flavor === 'gpt' || flavor === 'openai') return 'Codex';
                                if (flavor === 'gemini') return 'Gemini';
                                if (flavor === 'openclaw') return 'OpenClaw';
                                return flavor;
                            })()}
                            icon={<Ionicons name="sparkles-outline" />}
                            showChevron={false}
                        />
                        {getRigIdentity(session.metadata)?.modelName && (
                            <Item
                                title="Model"
                                subtitle={getRigIdentity(session.metadata)!.modelName!}
                                subtitleStyle={styles.mono}
                                icon={<Ionicons name="hardware-chip-outline" />}
                                showChevron={false}
                            />
                        )}
                        {!isRigMetadata(session.metadata) && <Item
                            title="Sandbox"
                            subtitle={formatSandboxMetadata(session.metadata.sandbox, session.metadata.homeDir)}
                            subtitleStyle={styles.mono}
                            icon={<Ionicons name="shield-outline" />}
                            showChevron={false}
                        />}
                        {!isRigMetadata(session.metadata) && <Item
                            title="Dangerously Skip Permissions"
                            subtitle={formatDangerouslySkipPermissionsMetadata(
                                session.metadata.dangerouslySkipPermissions,
                                session.metadata.flavor,
                                session.permissionMode,
                                session.metadata.sandbox,
                            )}
                            icon={<Ionicons name="warning-outline" />}
                            showChevron={false}
                        />}
                        {session.metadata.hostPid && (
                            <Item
                                title={t('sessionInfo.processId')}
                                subtitle={session.metadata.hostPid.toString()}
                                subtitleStyle={styles.mono}
                                icon={<Ionicons name="terminal-outline" />}
                                showChevron={false}
                            />
                        )}
                        {session.metadata.happyHomeDir && (
                            <Item
                                title={t('sessionInfo.happyHome')}
                                subtitle={formatPathRelativeToHome(session.metadata.happyHomeDir, session.metadata.homeDir)}
                                subtitleStyle={styles.mono}
                                icon={<Ionicons name="home-outline" />}
                                showChevron={false}
                            />
                        )}
                        <Item
                            title={t('sessionInfo.copyMetadata')}
                            icon={<Ionicons name="copy-outline" />}
                            onPress={handleCopyMetadata}
                        />
                        <Item
                            title={t('sessionInfo.copyMetadata') + '\n& Client Logs'}
                            icon={<Ionicons name="document-text-outline" />}
                            onPress={handleCopyMetadataAndLogs}
                        />
                    </ItemGroup>
                )}

                {/* Agent State */}
                {session.agentState && session.metadata?.client?.id !== 'rig' && (
                    <ItemGroup title={t('sessionInfo.agentState')}>
                        <Item
                            title={t('sessionInfo.controlledByUser')}
                            detail={session.agentState.controlledByUser ? t('common.yes') : t('common.no')}
                            icon={<Ionicons name="person-outline" />}
                            showChevron={false}
                        />
                        {session.agentState.requests && Object.keys(session.agentState.requests).length > 0 && (
                            <Item
                                title={t('sessionInfo.pendingRequests')}
                                detail={Object.keys(session.agentState.requests).length.toString()}
                                icon={<Ionicons name="hourglass-outline" />}
                                showChevron={false}
                            />
                        )}
                    </ItemGroup>
                )}

                {/* Activity */}
                <ItemGroup title={t('sessionInfo.activity')}>
                    <Item
                        title={t('sessionInfo.thinking')}
                        detail={session.thinking ? t('common.yes') : t('common.no')}
                        icon={<Ionicons name="bulb-outline" />}
                        showChevron={false}
                    />
                    {session.thinking && (
                        <Item
                            title={t('sessionInfo.thinkingSince')}
                            subtitle={formatDate(session.thinkingAt)}
                            icon={<Ionicons name="timer-outline" />}
                            showChevron={false}
                        />
                    )}
                    {(session.metadata?.activity?.subagents.running ?? 0) + (session.metadata?.activity?.subagents.queued ?? 0) > 0 && (
                        <Item
                            title="Subagents"
                            detail={`${session.metadata!.activity!.subagents.running} running · ${session.metadata!.activity!.subagents.queued} queued`}
                            icon={<Ionicons name="people-outline" />}
                            showChevron={false}
                        />
                    )}
                    {(session.metadata?.activity?.workflows.running ?? 0) > 0 && (
                        <Item title="Workflows" detail={`${session.metadata!.activity!.workflows.running} running`} icon={<Ionicons name="git-network-outline" />} showChevron={false} />
                    )}
                    {(session.metadata?.activity?.processes.running ?? 0) > 0 && (
                        <Item title="Background processes" detail={`${session.metadata!.activity!.processes.running} running`} icon={<Ionicons name="terminal-outline" />} showChevron={false} />
                    )}
                    {(session.metadata?.activity?.tasks.pending ?? 0) + (session.metadata?.activity?.tasks.inProgress ?? 0) > 0 && (
                        <Item title="Tasks" detail={`${session.metadata!.activity!.tasks.inProgress} in progress · ${session.metadata!.activity!.tasks.pending} pending`} icon={<Ionicons name="checkbox-outline" />} showChevron={false} />
                    )}
                </ItemGroup>

                {/* Raw JSON (Dev Mode Only) */}
                {devModeEnabled && (
                    <ItemGroup title="Raw JSON (Dev Mode)">
                        {session.agentState && (
                            <>
                                <Item
                                    title="Agent State"
                                    icon={<Ionicons name="code-working-outline" />}
                                    showChevron={false}
                                />
                                <View style={styles.rawJsonWrap}>
                                    <CodeView
                                        code={JSON.stringify(session.agentState, null, 2)}
                                        language="json"
                                    />
                                </View>
                            </>
                        )}
                        {session.metadata && (
                            <>
                                <Item
                                    title="Metadata"
                                    icon={<Ionicons name="information-circle-outline" />}
                                    showChevron={false}
                                />
                                <View style={styles.rawJsonWrap}>
                                    <CodeView
                                        code={JSON.stringify(session.metadata, null, 2)}
                                        language="json"
                                    />
                                </View>
                            </>
                        )}
                        {sessionStatus && (
                            <>
                                <Item
                                    title="Session Status"
                                    icon={<Ionicons name="analytics-outline" />}
                                    showChevron={false}
                                />
                                <View style={styles.rawJsonWrap}>
                                    <CodeView
                                        code={JSON.stringify({
                                            isConnected: sessionStatus.isConnected,
                                            statusText: sessionStatus.statusText,
                                            statusColor: sessionStatus.statusColor,
                                            statusDotColor: sessionStatus.statusDotColor,
                                            isPulsing: sessionStatus.isPulsing
                                        }, null, 2)}
                                        language="json"
                                    />
                                </View>
                            </>
                        )}
                        {/* Full Session Object */}
                        <Item
                            title="Full Session Object"
                            icon={<Ionicons name="document-text-outline" />}
                            showChevron={false}
                        />
                        <View style={styles.rawJsonWrap}>
                            <CodeView
                                code={JSON.stringify(session, null, 2)}
                                language="json"
                            />
                        </View>
                    </ItemGroup>
                )}
            </ItemList>
        </>
    );
}

export default React.memo(() => {
    const { theme } = useUnistyles();
    const styles = stylesheet;
    const { id } = useLocalSearchParams<{ id: string }>();
    const session = useSession(id);
    const isDataReady = useIsDataReady();

    // Handle three states: loading, deleted, and exists
    if (!isDataReady) {
        // Still loading data
        return (
            <View style={styles.stateWrap}>
                <Ionicons name="hourglass-outline" size={theme.iconSize.xlarge} color={theme.colors.textFaint} />
                <Text style={styles.stateTitle}>{t('common.loading')}</Text>
            </View>
        );
    }

    if (!session) {
        // Session has been deleted or doesn't exist
        return (
            <View style={styles.stateWrap}>
                <Ionicons name="trash-outline" size={theme.iconSize.xlarge} color={theme.colors.textFaint} />
                <Text style={styles.stateTitle}>{t('errors.sessionDeleted')}</Text>
                <Text style={styles.stateSubtitle}>{t('errors.sessionDeletedDescription')}</Text>
            </View>
        );
    }

    return <SessionInfoContent session={session} />;
});

function CopyableItem({ title, subtitle, subtitleStyle, icon, copyText }: { title: string; subtitle: string; subtitleStyle?: any; icon: React.ReactNode; copyText: string }) {
    const { theme } = useUnistyles();
    const [copied, setCopied] = React.useState(false);
    return (
        <Item
            title={title}
            subtitle={subtitle}
            subtitleStyle={subtitleStyle}
            icon={icon}
            showChevron={false}
            rightElement={
                <Ionicons
                    name={copied ? 'checkmark' : 'copy-outline'}
                    size={theme.iconSize.medium}
                    color={copied ? theme.colors.success : theme.colors.textSecondary}
                />
            }
            onPress={async () => {
                await Clipboard.setStringAsync(copyText);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            }}
        />
    );
}

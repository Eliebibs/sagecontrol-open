import React, { useState, useMemo, useCallback, useRef } from 'react';
import { View, Text, ActivityIndicator, RefreshControl, Platform, Pressable } from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { Item } from '@/components/Item';
import { ItemGroup } from '@/components/ItemGroup';
import { ItemList } from '@/components/ItemList';
import { useSessions, useMachine } from '@/sync/storage';
import { Ionicons, Octicons } from '@expo/vector-icons';
import type { Session } from '@/sync/storageTypes';
import { machineStopDaemon, machineUpdateMetadata, machineDelete } from '@/sync/ops';
import { Modal } from '@/modal';
import { formatPathRelativeToHome, getSessionName, getSessionSubtitle } from '@/utils/sessionUtils';
import { isMachineOnline } from '@/utils/machineUtils';
import { sync } from '@/sync/sync';
import { useUnistyles, StyleSheet } from 'react-native-unistyles';
import { t } from '@/text';
import { useNavigateToSession } from '@/hooks/useNavigateToSession';
import { machineSpawnNewSession } from '@/sync/ops';
import { resolveAbsolutePath } from '@/utils/pathUtils';
import { MultiTextInput, type MultiTextInputHandle } from '@/components/MultiTextInput';
import { BrowserLoginsSheet } from '@/browser/BrowserLoginsSheet';

const styles = StyleSheet.create((theme) => ({
    headerTitleWrap: {
        alignItems: 'center',
        gap: 2,
    },
    headerTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.orbit.space[2],
    },
    headerDot: {
        width: theme.orbit.size.glyph,
        height: theme.orbit.size.glyph,
        borderRadius: theme.orbit.radius.round,
    },
    headerName: {
        fontFamily: theme.orbit.type.family.mono,
        fontWeight: '600',
        fontSize: theme.orbit.type.body.size,
        letterSpacing: theme.orbit.type.body.tracking,
        color: theme.orbit.colors.ink,
    },
    headerStatus: {
        fontFamily: theme.orbit.type.family.sans,
        fontSize: theme.orbit.type.micro.size,
        lineHeight: theme.orbit.type.micro.lineHeight,
        letterSpacing: theme.orbit.type.micro.tracking,
        textTransform: 'uppercase',
    },
    pathInputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.orbit.space[2],
        paddingHorizontal: theme.orbit.space[4],
        paddingVertical: theme.orbit.space[4],
    },
    pathInput: {
        flex: 1,
        borderRadius: theme.orbit.radius.control,
        backgroundColor: theme.orbit.colors.raised,
        borderWidth: 1,
        borderColor: theme.orbit.colors.hairline,
        minHeight: theme.orbit.size.touch,
        position: 'relative',
        paddingHorizontal: theme.orbit.space[3],
        paddingVertical: theme.orbit.space[2],
    },
    inlineSendButton: {
        position: 'absolute',
        right: theme.orbit.space[2],
        bottom: theme.orbit.space[2],
        width: theme.orbit.size.touch - theme.orbit.space[3],
        height: theme.orbit.size.touch - theme.orbit.space[3],
        borderRadius: theme.orbit.radius.round,
        justifyContent: 'center',
        alignItems: 'center',
    },
    inlineSendActive: {
        backgroundColor: theme.orbit.colors.core,
    },
    inlineSendInactive: {
        backgroundColor: theme.orbit.colors.raisedHigh,
    },
    mono: {
        fontFamily: theme.orbit.type.family.mono,
        fontSize: theme.orbit.type.mono.size,
        lineHeight: theme.orbit.type.mono.lineHeight,
    },
    cliState: {
        fontFamily: theme.orbit.type.family.sans,
        fontSize: theme.orbit.type.label.size,
    },
    notFoundWrap: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    notFoundText: {
        fontFamily: theme.orbit.type.family.sans,
        fontSize: theme.orbit.type.body.size,
        color: theme.orbit.colors.inkSoft,
    },
    linkRowTitle: {
        textAlign: 'center',
        color: theme.orbit.colors.link,
    },
}));

export default function MachineDetailScreen() {
    const { theme } = useUnistyles();
    const { id: machineId } = useLocalSearchParams<{ id: string }>();
    const router = useRouter();
    const sessions = useSessions();
    const machine = useMachine(machineId!);
    const navigateToSession = useNavigateToSession();
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isStoppingDaemon, setIsStoppingDaemon] = useState(false);
    const [isRenamingMachine, setIsRenamingMachine] = useState(false);
    const [isDeletingMachine, setIsDeletingMachine] = useState(false);
    const [customPath, setCustomPath] = useState('');
    const [isSpawning, setIsSpawning] = useState(false);
    const inputRef = useRef<MultiTextInputHandle>(null);
    const [showAllPaths, setShowAllPaths] = useState(false);

    const machineSessions = useMemo(() => {
        if (!sessions || !machineId) return [];

        return sessions.filter(item => {
            if (typeof item === 'string') return false;
            const session = item as Session;
            return session.metadata?.machineId === machineId;
        }) as Session[];
    }, [sessions, machineId]);

    const previousSessions = useMemo(() => {
        return [...machineSessions]
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
            .slice(0, 5);
    }, [machineSessions]);

    const recentPaths = useMemo(() => {
        const paths = new Set<string>();
        machineSessions.forEach(session => {
            if (session.metadata?.path) {
                paths.add(session.metadata.path);
            }
        });
        return Array.from(paths).sort();
    }, [machineSessions]);

    const pathsToShow = useMemo(() => {
        if (showAllPaths) return recentPaths;
        return recentPaths.slice(0, 5);
    }, [recentPaths, showAllPaths]);

    // Determine daemon status from metadata
    const daemonStatus = useMemo(() => {
        if (!machine) return 'unknown';

        // Check metadata for daemon status
        const metadata = machine.metadata as any;
        if (metadata?.daemonLastKnownStatus === 'shutting-down') {
            return 'stopped';
        }

        // Use machine online status as proxy for daemon status
        return isMachineOnline(machine) ? 'likely alive' : 'stopped';
    }, [machine]);

    const handleStopDaemon = async () => {
        // Show confirmation modal using alert with buttons
        Modal.alert(
            'Stop Daemon?',
            'You will not be able to spawn new sessions on this machine until you restart the daemon on your computer again. Your current sessions will stay alive.',
            [
                {
                    text: 'Cancel',
                    style: 'cancel'
                },
                {
                    text: 'Stop Daemon',
                    style: 'destructive',
                    onPress: async () => {
                        setIsStoppingDaemon(true);
                        try {
                            const result = await machineStopDaemon(machineId!);
                            Modal.alert('Daemon Stopped', result.message);
                            // Refresh to get updated metadata
                            await sync.refreshMachines();
                        } catch (error) {
                            Modal.alert(t('common.error'), 'Failed to stop daemon. It may not be running.');
                        } finally {
                            setIsStoppingDaemon(false);
                        }
                    }
                }
            ]
        );
    };

    const handleRefresh = async () => {
        setIsRefreshing(true);
        await sync.refreshMachines();
        setIsRefreshing(false);
    };

    const handleDeleteMachine = async () => {
        if (!machineId) return;
        const confirmed = await Modal.confirm(
            t('machine.deleteConfirmTitle'),
            t('machine.deleteConfirmMessage'),
            { cancelText: t('common.cancel'), confirmText: t('common.delete'), destructive: true }
        );
        if (!confirmed) return;

        setIsDeletingMachine(true);
        try {
            const result = await machineDelete(machineId);
            if (result.success) {
                router.back();
            } else {
                Modal.alert(t('common.error'), result.message || t('machine.deleteFailed'));
            }
        } catch (error) {
            Modal.alert(
                t('common.error'),
                error instanceof Error ? error.message : t('machine.deleteFailed')
            );
        } finally {
            setIsDeletingMachine(false);
        }
    };

    const handleRenameMachine = async () => {
        if (!machine || !machineId) return;

        const newDisplayName = await Modal.prompt(
            'Rename Machine',
            'Give this machine a custom name. Leave empty to use the default hostname.',
            {
                defaultValue: machine.metadata?.displayName || '',
                placeholder: machine.metadata?.host || 'Enter machine name',
                cancelText: t('common.cancel'),
                confirmText: t('common.rename')
            }
        );

        if (newDisplayName !== null) {
            setIsRenamingMachine(true);
            try {
                const updatedMetadata = {
                    ...machine.metadata!,
                    displayName: newDisplayName.trim() || undefined
                };

                await machineUpdateMetadata(
                    machineId,
                    updatedMetadata,
                    machine.metadataVersion
                );

                Modal.alert(t('common.success'), 'Machine renamed successfully');
            } catch (error) {
                Modal.alert(
                    'Error',
                    error instanceof Error ? error.message : 'Failed to rename machine'
                );
                // Refresh to get latest state
                await sync.refreshMachines();
            } finally {
                setIsRenamingMachine(false);
            }
        }
    };

    const handleStartSession = async (approvedNewDirectoryCreation: boolean = false): Promise<void> => {
        if (!machine || !machineId) return;
        try {
            const pathToUse = (customPath.trim() || '~');
            if (!isMachineOnline(machine)) return;
            setIsSpawning(true);
            const absolutePath = resolveAbsolutePath(pathToUse, machine?.metadata?.homeDir);
            const result = await machineSpawnNewSession({
                machineId: machineId!,
                directory: absolutePath,
                approvedNewDirectoryCreation
            });
            switch (result.type) {
                case 'success':
                    // Dismiss machine picker & machine detail screen
                    router.back();
                    router.back();
                    navigateToSession(result.sessionId);
                    break;
                case 'requestToApproveDirectoryCreation': {
                    const approved = await Modal.confirm('Create Directory?', `The directory '${result.directory}' does not exist. Would you like to create it?`, { cancelText: t('common.cancel'), confirmText: t('common.create') });
                    if (approved) {
                        await handleStartSession(true);
                    }
                    break;
                }
                case 'error':
                    Modal.alert(t('common.error'), result.errorMessage);
                    break;
            }
        } catch (error) {
            let errorMessage = 'Failed to start session. Make sure the daemon is running on the target machine.';
            if (error instanceof Error && !error.message.includes('Failed to spawn session')) {
                errorMessage = error.message;
            }
            Modal.alert(t('common.error'), errorMessage);
        } finally {
            setIsSpawning(false);
        }
    };

    const pastUsedRelativePath = useCallback((session: Session) => {
        if (!session.metadata) return 'unknown path';
        return formatPathRelativeToHome(session.metadata.path, session.metadata.homeDir);
    }, []);

    if (!machine) {
        return (
            <>
                <Stack.Screen
                    options={{
                        headerShown: true,
                        headerTitle: '',
                        headerBackTitle: t('machine.back')
                    }}
                />
                <View style={styles.notFoundWrap}>
                    <Text style={styles.notFoundText}>
                        Machine not found
                    </Text>
                </View>
            </>
        );
    }

    const metadata = machine.metadata;
    const machineName = metadata?.displayName || metadata?.host || 'unknown machine';
    const isOnline = isMachineOnline(machine);

    const spawnButtonDisabled = !customPath.trim() || isSpawning || !isOnline;

    return (
        <>
            <Stack.Screen
                options={{
                    headerShown: true,
                    headerTitle: () => (
                        <View style={styles.headerTitleWrap}>
                            <View style={styles.headerTitleRow}>
                                <View
                                    style={[
                                        styles.headerDot,
                                        { backgroundColor: isOnline ? theme.orbit.colors.ready : theme.orbit.colors.off },
                                    ]}
                                    accessibilityLabel={`machine-${isOnline ? 'online' : 'offline'}`}
                                />
                                <Text style={styles.headerName} numberOfLines={1}>
                                    {machineName}
                                </Text>
                            </View>
                            <Text
                                style={[
                                    styles.headerStatus,
                                    { color: isOnline ? theme.orbit.colors.ready : theme.orbit.colors.inkFaint },
                                ]}
                            >
                                {isOnline ? t('status.online') : t('status.offline')}
                            </Text>
                        </View>
                    ),
                    headerRight: () => (
                        <Pressable
                            onPress={handleRenameMachine}
                            hitSlop={10}
                            style={{
                                opacity: isRenamingMachine ? 0.5 : 1
                            }}
                            disabled={isRenamingMachine}
                        >
                            <Octicons
                                name="pencil"
                                size={theme.orbit.size.icon}
                                color={theme.orbit.colors.inkSoft}
                            />
                        </Pressable>
                    ),
                    headerBackTitle: t('machine.back')
                }}
            />
            <ItemList
                refreshControl={
                    <RefreshControl
                        refreshing={isRefreshing}
                        onRefresh={handleRefresh}
                    />
                }
                keyboardShouldPersistTaps="handled"
            >
                {/* Launch section */}
                {machine && (
                    <>
                        {!isOnline && (
                            <ItemGroup>
                                <Item
                                    title={t('machine.offlineUnableToSpawn')}
                                    subtitle={t('machine.offlineHelp')}
                                    subtitleLines={0}
                                    showChevron={false}
                                />
                            </ItemGroup>
                        )}
                        <ItemGroup title={t('machine.launchNewSessionInDirectory')}>
                        <View style={{ opacity: isOnline ? 1 : 0.5 }}>
                            <View style={styles.pathInputContainer}>
                                <View style={[styles.pathInput, { paddingVertical: theme.orbit.space[2] }]}>
                                    <MultiTextInput
                                        ref={inputRef}
                                        value={customPath}
                                        onChangeText={setCustomPath}
                                        placeholder={'Enter custom path'}
                                        maxHeight={76}
                                        paddingTop={8}
                                        paddingBottom={8}
                                        paddingRight={48}
                                    />
                                    <Pressable
                                        onPress={() => handleStartSession()}
                                        disabled={spawnButtonDisabled}
                                        style={[
                                            styles.inlineSendButton,
                                            spawnButtonDisabled ? styles.inlineSendInactive : styles.inlineSendActive
                                        ]}
                                        accessibilityRole="button"
                                        accessibilityLabel="Spawn session"
                                    >
                                        {isSpawning ? (
                                            <ActivityIndicator size="small" color={theme.orbit.colors.inkSoft} />
                                        ) : (
                                            <Ionicons
                                                name="play"
                                                size={theme.orbit.size.iconSmall}
                                                color={spawnButtonDisabled ? theme.orbit.colors.inkSoft : theme.orbit.colors.onCore}
                                                style={{ marginLeft: 1 }}
                                            />
                                        )}
                                    </Pressable>
                                </View>
                            </View>
                            <View style={{ paddingTop: theme.orbit.space[1] }} />
                            {pathsToShow.map((path, index) => {
                                const display = formatPathRelativeToHome(path, machine.metadata?.homeDir);
                                const isSelected = customPath.trim() === display;
                                const isLast = index === pathsToShow.length - 1;
                                const hideDivider = isLast && pathsToShow.length <= 5;
                                return (
                                    <Item
                                        key={path}
                                        title={display}
                                        titleStyle={styles.mono}
                                        leftElement={<Ionicons name="folder-outline" size={theme.orbit.size.iconSmall} color={theme.orbit.colors.inkSoft} />}
                                        onPress={isOnline ? () => {
                                            setCustomPath(display);
                                            setTimeout(() => inputRef.current?.focus(), 50);
                                        } : undefined}
                                        disabled={!isOnline}
                                        selected={isSelected}
                                        showChevron={false}
                                        showDivider={!hideDivider}
                                    />
                                );
                            })}
                            {recentPaths.length > 5 && (
                                <Item
                                    title={showAllPaths ? t('machineLauncher.showLess') : t('machineLauncher.showAll', { count: recentPaths.length })}
                                    onPress={() => setShowAllPaths(!showAllPaths)}
                                    showChevron={false}
                                    showDivider={false}
                                    titleStyle={styles.linkRowTitle}
                                />
                            )}
                        </View>
                        </ItemGroup>
                    </>
                )}

                <ItemGroup title="Shared browser">
                    <Item title="Connect browser logins"
                        subtitle={isOnline ? 'Use a selected browser profile from this host in SageBrowser' : 'Bring this host online to connect its browser logins'}
                        icon={<Ionicons name="key-outline" />} disabled={!isOnline}
                        onPress={() => Modal.show({ component: BrowserLoginsSheet, props: { machineId, machineName } })} />
                </ItemGroup>

                {/* Daemon */}
                <ItemGroup title={t('machine.daemon')}>
                        <Item
                            title={t('machine.status')}
                            detail={daemonStatus}
                            detailStyle={{
                                color: daemonStatus === 'likely alive' ? theme.orbit.colors.ready : theme.orbit.colors.needsYou
                            }}
                            showChevron={false}
                        />
                        <Item
                            title={t('machine.stopDaemon')}
                            destructive={daemonStatus !== 'stopped'}
                            onPress={daemonStatus === 'stopped' ? undefined : handleStopDaemon}
                            disabled={isStoppingDaemon || daemonStatus === 'stopped'}
                            rightElement={
                                isStoppingDaemon ? (
                                    <ActivityIndicator size="small" color={theme.orbit.colors.inkSoft} />
                                ) : (
                                    <Ionicons
                                        name="stop-circle-outline"
                                        size={theme.orbit.size.icon}
                                        color={daemonStatus === 'stopped' ? theme.orbit.colors.inkFaint : theme.orbit.colors.danger}
                                    />
                                )
                            }
                        />
                        {machine.daemonState && (
                            <>
                                {machine.daemonState.pid && (
                                    <Item
                                        title={t('machine.lastKnownPid')}
                                        subtitle={String(machine.daemonState.pid)}
                                        subtitleStyle={styles.mono}
                                    />
                                )}
                                {machine.daemonState.httpPort && (
                                    <Item
                                        title={t('machine.lastKnownHttpPort')}
                                        subtitle={String(machine.daemonState.httpPort)}
                                        subtitleStyle={styles.mono}
                                    />
                                )}
                                {machine.daemonState.startTime && (
                                    <Item
                                        title={t('machine.startedAt')}
                                        subtitle={new Date(machine.daemonState.startTime).toLocaleString()}
                                    />
                                )}
                                {machine.daemonState.startedWithCliVersion && (
                                    <Item
                                        title={t('machine.cliVersion')}
                                        subtitle={machine.daemonState.startedWithCliVersion}
                                        subtitleStyle={styles.mono}
                                    />
                                )}
                            </>
                        )}
                        <Item
                            title={t('machine.daemonStateVersion')}
                            subtitle={String(machine.daemonStateVersion)}
                            subtitleStyle={styles.mono}
                        />
                </ItemGroup>

                {/* CLI Availability */}
                {metadata?.cliAvailability && (
                    <ItemGroup title={t('machine.cliAvailability')}>
                        {([
                            ['Claude', metadata.cliAvailability.claude],
                            ['Codex', metadata.cliAvailability.codex],
                            ['Gemini', metadata.cliAvailability.gemini],
                            ['OpenClaw', metadata.cliAvailability.openclaw],
                        ] as const).map(([label, installed]) => (
                            <Item
                                key={label}
                                title={label}
                                showChevron={false}
                                rightElement={
                                    <Text style={[styles.cliState, { color: installed ? theme.orbit.colors.ready : theme.orbit.colors.inkFaint }]}>
                                        {installed ? t('machine.cliInstalled') : t('machine.cliNotFound')}
                                    </Text>
                                }
                            />
                        ))}
                        <Item
                            title={t('machine.lastDetected')}
                            subtitle={new Date(metadata.cliAvailability.detectedAt).toLocaleString()}
                            showChevron={false}
                        />
                    </ItemGroup>
                )}

                {/* Previous Sessions (debug view) */}
                {previousSessions.length > 0 && (
                    <ItemGroup title={'Previous Sessions (up to 5 most recent)'}>
                        {previousSessions.map(session => (
                            <Item
                                key={session.id}
                                title={getSessionName(session)}
                                subtitle={getSessionSubtitle(session)}
                                onPress={() => navigateToSession(session.id)}
                            />
                        ))}
                    </ItemGroup>
                )}

                {/* Machine */}
                <ItemGroup title={t('machine.machineGroup')}>
                        <Item
                            title={t('machine.host')}
                            subtitle={metadata?.host || machineId}
                            subtitleStyle={styles.mono}
                        />
                        <Item
                            title={t('machine.machineId')}
                            subtitle={machineId}
                            subtitleStyle={styles.mono}
                        />
                        {metadata?.username && (
                            <Item
                                title={t('machine.username')}
                                subtitle={metadata.username}
                                subtitleStyle={styles.mono}
                            />
                        )}
                        {metadata?.homeDir && (
                            <Item
                                title={t('machine.homeDirectory')}
                                subtitle={metadata.homeDir}
                                subtitleStyle={styles.mono}
                            />
                        )}
                        {metadata?.platform && (
                            <Item
                                title={t('machine.platform')}
                                subtitle={metadata.platform}
                                subtitleStyle={styles.mono}
                            />
                        )}
                        {metadata?.arch && (
                            <Item
                                title={t('machine.architecture')}
                                subtitle={metadata.arch}
                                subtitleStyle={styles.mono}
                            />
                        )}
                        <Item
                            title={t('machine.lastSeen')}
                            subtitle={machine.activeAt ? new Date(machine.activeAt).toLocaleString() : t('machine.never')}
                        />
                        <Item
                            title={t('machine.metadataVersion')}
                            subtitle={String(machine.metadataVersion)}
                            subtitleStyle={styles.mono}
                        />
                </ItemGroup>

                {/* Danger zone */}
                <ItemGroup title={t('machine.dangerZone')} footer={t('machine.deleteFooter')}>
                    <Item
                        title={t('machine.delete')}
                        destructive
                        onPress={handleDeleteMachine}
                        disabled={isDeletingMachine}
                        showChevron={false}
                        rightElement={
                            isDeletingMachine ? (
                                <ActivityIndicator size="small" color={theme.orbit.colors.inkSoft} />
                            ) : (
                                <Ionicons name="trash-outline" size={theme.orbit.size.icon} color={theme.orbit.colors.danger} />
                            )
                        }
                    />
                </ItemGroup>
            </ItemList>
        </>
    );
}

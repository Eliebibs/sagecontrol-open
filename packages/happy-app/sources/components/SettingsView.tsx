import { NativeScrollEvent, NativeSyntheticEvent, View, Platform } from 'react-native';
import { openExternalUrl } from '@/utils/openExternalUrl';
import { Image } from 'expo-image';
import * as React from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useAuth } from '@/auth/AuthContext';
import { Item } from '@/components/Item';
import { ItemGroup } from '@/components/ItemGroup';
import { ItemList } from '@/components/ItemList';
import { useEntitlement, useLocalSettingMutable, useSetting } from '@/sync/storage';
import { sync } from '@/sync/sync';
import { trackWhatsNewClicked } from '@/track';
import { Modal } from '@/modal';
import { useMultiClick } from '@/hooks/useMultiClick';
import { useUpdates } from '@/hooks/useUpdates';
import { useAllMachines } from '@/sync/storage';
import { Switch } from '@/components/Switch';
import { useMachineUpdate } from '@/components/MachineUpdateRow';
import { openFeedback } from '@/feedback/feedbackController';
import { OrbitText } from '@/orbit/Text';
import { StatusGlyph } from '@/orbit/StatusGlyph';
import { isMachineOnline } from '@/utils/machineUtils';
import { formatLastSeen } from '@/utils/sessionUtils';
import { useUnistyles } from 'react-native-unistyles';
import { useHappyAction } from '@/hooks/useHappyAction';
import { getGitHubOAuthParams, disconnectGitHub } from '@/sync/apiGithub';
import { disconnectService } from '@/sync/apiServices';
import { useProfile } from '@/sync/storage';
import { t } from '@/text';

type BuildConfig = {
    buildCommitSha?: unknown;
    buildCommitTimestamp?: unknown;
};

function getBuildConfig(): BuildConfig {
    const appConfig = Constants.expoConfig?.extra?.app;
    return appConfig && typeof appConfig === 'object' ? appConfig as BuildConfig : {};
}

function formatUtcTimestamp(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }

    return date.toISOString()
        .replace(/\.\d{3}Z$/, 'Z')
        .replace(/:\d{2}Z$/, 'Z')
        .replace('T', ' ')
        .replace('Z', ' UTC');
}

function formatBuildSubtitle(buildConfig: BuildConfig): string | undefined {
    const commitTimestamp = typeof buildConfig.buildCommitTimestamp === 'string'
        ? formatUtcTimestamp(buildConfig.buildCommitTimestamp)
        : undefined;
    const commitSha = typeof buildConfig.buildCommitSha === 'string'
        ? buildConfig.buildCommitSha.slice(0, 7)
        : undefined;

    if (!commitTimestamp && !commitSha) {
        return undefined;
    }

    return [
        commitTimestamp ? `Commit ${commitTimestamp}` : 'Commit',
        commitSha,
    ].filter(Boolean).join(' / ');
}

const SETTINGS_COLUMN_MAX_WIDTH = 640;

function MachineRows({ machine, showDivider, onOpen }: {
    machine: ReturnType<typeof useAllMachines>[number];
    showDivider?: boolean;
    onOpen: () => void;
}) {
    const online = isMachineOnline(machine);
    const host = machine.metadata?.host || 'Unknown';
    const displayName = machine.metadata?.displayName;
    const { state, check, apply } = useMachineUpdate(machine.id, online);
    const actionable = online && (state.kind === 'behind' || state.kind === 'failed');

    const subtitleParts: string[] = [];
    if (displayName && displayName !== host) subtitleParts.push(host);
    else if (!displayName && machine.metadata?.platform) subtitleParts.push(machine.metadata.platform);
    subtitleParts.push(online
        ? t('status.online')
        : t('status.lastSeen', { time: formatLastSeen(machine.activeAt, false) }));

    return (
        <>
            <Item
                title={displayName || host}
                subtitle={subtitleParts.join(' · ')}
                leftElement={<StatusGlyph state={online ? 'ready' : 'off'} />}
                onPress={onOpen}
                showDivider={actionable || showDivider}
            />
            {actionable && (
                <Item
                    title={state.kind === 'behind'
                        ? t('sidebar.machineUpdateAvailable', { count: state.count })
                        : t('sidebar.machineUpdateFailed')}
                    subtitle={t('you.machineServiceUpdate')}
                    icon={<Ionicons name="cloud-download-outline" />}
                    onPress={() => { void (state.kind === 'behind' ? apply() : check(false)); }}
                    showChevron={false}
                    showDivider={showDivider}
                />
            )}
        </>
    );
}

export const SettingsView = React.memo(function SettingsView({
    topContentInset = 0,
    bottomContentInset = 0,
    onScroll,
}: {
    topContentInset?: number;
    bottomContentInset?: number;
    onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const router = useRouter();
    const updates = useUpdates();
    const appVersion = Constants.expoConfig?.version || '1.0.0';
    const runtimeVersion = typeof Constants.expoConfig?.runtimeVersion === 'string'
        ? Constants.expoConfig.runtimeVersion
        : undefined;
    const versionDetail = [
        appVersion,
        runtimeVersion ? `runtime ${runtimeVersion}` : undefined,
    ].filter(Boolean).join(' / ');
    const versionSubtitle = formatBuildSubtitle(getBuildConfig());
    const auth = useAuth();
    const [devModeEnabled, setDevModeEnabled] = useLocalSettingMutable('devModeEnabled');
    const experiments = useSetting('experiments');
    const [showOfflineMachines, setShowOfflineMachines] = React.useState(false);
    const allMachinesWithOffline = useAllMachines({ includeOffline: true });
    const offlineMachineCount = React.useMemo(
        () => allMachinesWithOffline.filter(m => !isMachineOnline(m)).length,
        [allMachinesWithOffline]
    );
    const visibleMachines = React.useMemo(
        () => showOfflineMachines
            ? allMachinesWithOffline
            : allMachinesWithOffline.filter(isMachineOnline),
        [allMachinesWithOffline, showOfflineMachines]
    );
    const profile = useProfile();

    const handleGitHub = async () => {
        await openExternalUrl('https://github.com/slopus/happy');
    };

    const handleReportIssue = async () => {
        await openExternalUrl('https://github.com/slopus/happy/issues');
    };

    const handleVersionClick = useMultiClick(() => {
        const newDevMode = !devModeEnabled;
        setDevModeEnabled(newDevMode);
        Modal.alert(
            t('modals.developerMode'),
            newDevMode ? t('modals.developerModeEnabled') : t('modals.developerModeDisabled')
        );
    }, {
        requiredClicks: 10,
        resetTimeout: 2000
    });

    const isGitHubConnected = !!profile.github;
    const isAnthropicConnected = profile.connectedServices?.includes('anthropic') || false;

    const [connectingGitHub, connectGitHub] = useHappyAction(async () => {
        const params = await getGitHubOAuthParams(auth.credentials!);
        await openExternalUrl(params.url);
    });

    const [disconnectingGitHub, handleDisconnectGitHub] = useHappyAction(async () => {
        const confirmed = await Modal.confirm(
            t('modals.disconnectGithub'),
            t('modals.disconnectGithubConfirm'),
            { confirmText: t('modals.disconnect'), destructive: true }
        );
        if (confirmed) {
            await disconnectGitHub(auth.credentials!);
        }
    });

    const [connectingAnthropic, connectAnthropic] = useHappyAction(async () => {
        router.push('/settings/connect/claude');
    });

    const [disconnectingAnthropic, handleDisconnectAnthropic] = useHappyAction(async () => {
        const confirmed = await Modal.confirm(
            t('modals.disconnectService', { service: 'Claude' }),
            t('modals.disconnectServiceConfirm', { service: 'Claude' }),
            { confirmText: t('modals.disconnect'), destructive: true }
        );
        if (confirmed) {
            await disconnectService(auth.credentials!, 'anthropic');
            await sync.refreshProfile();
        }
    });

    const openAgentLb = React.useCallback(() => {
        const { AgentLBDialog } = require('@/agent-lb/AgentLBDialog') as typeof import('@/agent-lb/AgentLBDialog');
        Modal.show({ component: AgentLBDialog } as never);
    }, []);

    const isDesktop = Platform.OS === 'web';

    return (
        <ItemList
            style={{ paddingTop: 0 }}
            containerStyle={[
                { paddingTop: topContentInset, paddingBottom: bottomContentInset + o.space[5] },
                isDesktop && {
                    maxWidth: SETTINGS_COLUMN_MAX_WIDTH,
                    width: '100%',
                    alignSelf: 'center',
                },
            ]}
            onScroll={onScroll}
            scrollEventThrottle={16}
        >
            {!isDesktop && (
                <View style={{ paddingHorizontal: o.space[4] + o.space[3], paddingTop: o.space[4] }}>
                    <OrbitText variant="title" weight="semibold">{t('you.title')}</OrbitText>
                </View>
            )}

            {allMachinesWithOffline.length > 0 && (
                <ItemGroup title={t('you.sections.machines')}>
                    {visibleMachines.map((machine) => (
                        <MachineRows
                            key={machine.id}
                            machine={machine}
                            onOpen={() => router.push(`/machine/${machine.id}`)}
                        />
                    ))}
                    {offlineMachineCount > 0 && (
                        <Item
                            title={t('you.showOffline')}
                            detail={String(offlineMachineCount)}
                            rightElement={
                                <Switch value={showOfflineMachines} onValueChange={setShowOfflineMachines} />
                            }
                            showChevron={false}
                        />
                    )}
                </ItemGroup>
            )}

            <ItemGroup title={t('you.sections.agents')}>
                <Item
                    title={t('settings.agentDefaults')}
                    subtitle={t('settings.agentDefaultsSubtitle')}
                    icon={<Ionicons name="options-outline" />}
                    onPress={() => router.push('/settings/agents' as any)}
                />
                <Item
                    title={t('you.pastAgents')}
                    subtitle={t('you.pastAgentsSubtitle')}
                    icon={<Ionicons name="archive-outline" />}
                    onPress={() => router.push('/guild')}
                />
                <Item
                    title={t('you.loops')}
                    subtitle={t('you.loopsSubtitle')}
                    icon={<Ionicons name="repeat-outline" />}
                    onPress={() => router.push('/loops')}
                />
                <Item
                    title={t('settings.featuresTitle')}
                    subtitle={t('settings.featuresSubtitle')}
                    icon={<Ionicons name="flask-outline" />}
                    onPress={() => router.push('/settings/features')}
                />
                {experiments && (
                    <Item
                        title={t('settings.usage')}
                        subtitle={t('settings.usageSubtitle')}
                        icon={<Ionicons name="analytics-outline" />}
                        onPress={() => router.push('/settings/usage')}
                    />
                )}
            </ItemGroup>

            <ItemGroup title={t('you.sections.connections')}>
                <Item
                    title="Claude"
                    subtitle={isAnthropicConnected
                        ? t('settingsAccount.statusActive')
                        : t('settings.connectAccount')
                    }
                    icon={
                        <Image
                            source={require('@/assets/images/icon-claude.png')}
                            style={{ width: o.size.icon, height: o.size.icon }}
                            contentFit="contain"
                        />
                    }
                    onPress={isAnthropicConnected ? handleDisconnectAnthropic : connectAnthropic}
                    loading={connectingAnthropic || disconnectingAnthropic}
                    showChevron={false}
                />
                <Item
                    title={t('settings.github')}
                    subtitle={isGitHubConnected
                        ? t('settings.githubConnected', { login: profile.github?.login! })
                        : t('settings.connectGithubAccount')
                    }
                    icon={<Ionicons name="logo-github" />}
                    onPress={isGitHubConnected ? handleDisconnectGitHub : connectGitHub}
                    loading={connectingGitHub || disconnectingGitHub}
                    showChevron={false}
                />
                <Item
                    title={t('settings.account')}
                    subtitle={t('settings.accountSubtitle')}
                    icon={<Ionicons name="person-circle-outline" />}
                    onPress={() => router.push('/settings/account')}
                />
            </ItemGroup>

            <ItemGroup title={t('you.sections.voiceAudio')}>
                <Item
                    title={t('settings.voiceAssistant')}
                    subtitle={t('settings.voiceAssistantSubtitle')}
                    icon={<Ionicons name="mic-outline" />}
                    onPress={() => router.push('/settings/voice')}
                />
            </ItemGroup>

            <ItemGroup title={t('you.sections.appearance')}>
                <Item
                    title={t('settings.appearance')}
                    subtitle={t('settings.appearanceSubtitle')}
                    icon={<Ionicons name="color-palette-outline" />}
                    onPress={() => router.push('/settings/appearance')}
                />
            </ItemGroup>

            <ItemGroup title={t('you.sections.tools')}>
                <Item
                    title={t('you.agentLb')}
                    subtitle={t('you.agentLbSubtitle')}
                    icon={<Ionicons name="swap-horizontal-outline" />}
                    onPress={openAgentLb}
                    showChevron={false}
                />
                <Item
                    title={t('you.sendFeedback')}
                    subtitle={t('you.sendFeedbackSubtitle')}
                    icon={<Ionicons name="chatbubble-ellipses-outline" />}
                    onPress={() => { void openFeedback(); }}
                    showChevron={false}
                />
                <Item
                    title={t('you.server')}
                    subtitle={t('you.serverSubtitle')}
                    icon={<Ionicons name="server-outline" />}
                    onPress={() => router.push('/server')}
                />
            </ItemGroup>

            {/* About */}
            <ItemGroup title={t('you.sections.about')} footer={t('settings.aboutFooter')}>
                <Item
                    title={t('settings.whatsNew')}
                    subtitle={t('settings.whatsNewSubtitle')}
                    icon={<Ionicons name="sparkles-outline" />}
                    onPress={() => {
                        trackWhatsNewClicked();
                        router.push('/changelog');
                    }}
                />
                <Item
                    title={t('updateBanner.checkForUpdates')}
                    subtitle={
                        updates.manualState === 'checking' ? t('updateBanner.checking')
                            : updates.manualState === 'available' || updates.updateAvailable ? t('updateBanner.pressToApply')
                                : updates.manualState === 'upToDate' ? t('updateBanner.upToDate')
                                    : updates.manualState === 'unavailable' ? t('updateBanner.updatesUnavailable')
                                        : updates.manualState === 'error' ? t('common.error')
                                            : undefined
                    }
                    icon={<Ionicons name="cloud-download-outline" />}
                    detail={updates.manualState === 'available' || updates.updateAvailable ? t('updateBanner.updateAvailable') : undefined}
                    onPress={() => {
                        if (updates.manualState === 'available' || updates.updateAvailable) {
                            void updates.reloadApp();
                        } else {
                            void updates.manualCheck();
                        }
                    }}
                    showChevron={false}
                />
                <Item
                    title={t('common.version')}
                    subtitle={versionSubtitle}
                    subtitleLines={2}
                    detail={versionDetail}
                    icon={<Ionicons name="information-circle-outline" />}
                    onPress={handleVersionClick}
                    showChevron={false}
                />
                {(__DEV__ || devModeEnabled) && (
                    <Item
                        title={t('settings.developerTools')}
                        icon={<Ionicons name="construct-outline" />}
                        onPress={() => router.push('/dev')}
                    />
                )}
                <Item
                    title={t('settings.github')}
                    icon={<Ionicons name="logo-github" />}
                    detail="sageControl"
                    onPress={handleGitHub}
                />
                <Item
                    title={t('settings.reportIssue')}
                    icon={<Ionicons name="bug-outline" />}
                    onPress={handleReportIssue}
                />
                <Item
                    title={t('settings.privacyPolicy')}
                    icon={<Ionicons name="shield-checkmark-outline" />}
                    onPress={() => openExternalUrl('https://happy.engineering/privacy/')}
                />
                <Item
                    title={t('settings.termsOfService')}
                    icon={<Ionicons name="document-text-outline" />}
                    onPress={() => openExternalUrl('https://github.com/slopus/happy/blob/main/TERMS.md')}
                />
                {Platform.OS === 'ios' && (
                    <Item
                        title={t('settings.eula')}
                        icon={<Ionicons name="document-text-outline" />}
                        onPress={() => openExternalUrl('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/')}
                    />
                )}
            </ItemGroup>
        </ItemList>
    );
});

import * as React from 'react';
import { useRenderCount } from '@/dev/renderCount';
import { Platform, ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { Modal } from '@/modal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { startAgentsSync } from '@/agents/agentsSync';
import { startBrowserSync } from '@/browser/browserSync';
import { useFleetAttention } from '@/components/fleetAttention';
import { useWebTitle } from '@/components/VoiceControls';
import { DEFAULT_APP_ZOOM } from '@/hooks/useTauriZoom';
import {
    Hairline, OrbitButton, PendingGlyph, SkeletonFleet, OrbitField, OrbitIcon, OrbitIconButton, OrbitPressable, OrbitRow, OrbitText, StatusGlyph,
} from '@/orbit';
import { focusSession } from '@/panes/commands';
import { startLayoutSync } from '@/panes/layoutSync';
import { useHydration } from '@/sync/hydration';
import { useAllMachines, useLocalSettingMutable } from '@/sync/storage';
import { t } from '@/text';
import { isMachineOnline } from '@/utils/machineUtils';
import { isTauri } from '@/utils/isTauri';
import { AgentRow } from './AgentRow';
import { DecisionRow } from './DecisionRow';
import { filterFleet, flatOrder, groupByTab, type FleetAgent } from './fleetModel';
import { groupFleetByRepo, type FleetWorkspace, type RepoWorkspace } from '@/repoWorkspaces/model';
import { NewWorkspaceSheet, type WorkspaceTarget } from '@/repoWorkspaces/NewWorkspaceSheet';
import { useMembership, useRepoWorkspaces, useWorkspacesFresh } from '@/repoWorkspaces/store';
import { WorkspaceSheet } from '@/repoWorkspaces/WorkspaceSheet';
import { FleetMark } from './FleetMark';
import { HiddenGroup, LoopsLine, MachineUpdateLine, ParkedGroup, SectionLabel, VoiceLine } from './FleetSections';
import { useFleetAgents, useFocusedSessionId } from './useFleet';
import { useNow } from '@/loops/useNow';

const TAURI_CONTROL_LEFT = Math.ceil(92 / DEFAULT_APP_ZOOM);
const HEADER_HEIGHT = 44;
const TRAFFIC_LIGHT_BAND = 28;

const dragProps = (drag: boolean) => (isTauri() ? ({ dataSet: { tauriDragRegion: drag ? 'true' : 'false' } } as object) : {});

function Tip({ title, children }: { title: string; children: React.ReactNode }) {
    const ref = useWebTitle<View>(title);
    return <View ref={ref} collapsable={false} {...dragProps(false)}>{children}</View>;
}

function useRailKeyboard(rootRef: React.RefObject<View | null>, onEscape: () => boolean) {
    const escape = React.useRef(onEscape);
    escape.current = onEscape;
    React.useEffect(() => {
        if (Platform.OS !== 'web') return;
        const root = rootRef.current as unknown as HTMLElement | null;
        if (!root?.addEventListener) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (escape.current()) e.preventDefault();
                return;
            }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            const nodes = Array.from(root.querySelectorAll<HTMLElement>('[role="button"], input'))
                .filter((n) => n.getAttribute('aria-disabled') !== 'true' && n.offsetParent !== null);
            if (nodes.length === 0) return;
            const active = document.activeElement as HTMLElement | null;
            const current = nodes.findIndex((n) => n === active || n.contains(active));
            const delta = e.key === 'ArrowDown' ? 1 : -1;
            const next = current === -1 ? (delta === 1 ? 0 : nodes.length - 1) : Math.min(nodes.length - 1, Math.max(0, current + delta));
            e.preventDefault();
            nodes[next].focus();
        };
        root.addEventListener('keydown', onKey);
        return () => root.removeEventListener('keydown', onKey);
    }, [rootRef]);
}

function Header({ collapsed, onToggle, searchOpen, onSearch }: {
    collapsed: boolean;
    onToggle: () => void;
    searchOpen: boolean;
    onSearch: () => void;
}) {
    const { theme } = useUnistyles();
    const router = useRouter();
    const safeArea = useSafeAreaInsets();
    const inTauri = isTauri();
    const isMacTauri = inTauri && typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
    const newAgent = () => router.navigate('/new');

    const mark = (
        <Tip title={collapsed ? t('fleetRail.expand') : t('fleetRail.collapse')}>
            <OrbitPressable
                onPress={onToggle}
                hover
                accessibilityLabel={collapsed ? t('fleetRail.expand') : t('fleetRail.collapse')}
                style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: theme.orbit.radius.control }}
            >
                <FleetMark />
            </OrbitPressable>
        </Tip>
    );

    if (collapsed) {
        return (
            <View
                style={{ alignItems: 'center', gap: theme.orbit.space[1], paddingTop: safeArea.top + (isMacTauri ? TRAFFIC_LIGHT_BAND : theme.orbit.space[2]), paddingBottom: theme.orbit.space[1] }}
                {...dragProps(true)}
            >
                {mark}
                <Tip title={t('fleetRail.newAgentHint')}>
                    <OrbitIconButton icon="plus" accessibilityLabel={t('fleetRail.newAgentHint')} onPress={newAgent} />
                </Tip>
            </View>
        );
    }

    return (
        <View
            style={{
                height: safeArea.top + HEADER_HEIGHT,
                paddingTop: safeArea.top,
                paddingLeft: isMacTauri ? TAURI_CONTROL_LEFT : theme.orbit.space[3],
                paddingRight: theme.orbit.space[2],
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.orbit.space[2],
            }}
            {...dragProps(true)}
        >
            {mark}
            <View style={{ flex: 1 }} {...dragProps(true)}>
                <OrbitText variant="head" weight="semibold" numberOfLines={1}>{t('fleetRail.title')}</OrbitText>
            </View>
            <Tip title={t('fleetRail.search')}>
                <OrbitIconButton icon="search" size="sm" active={searchOpen} accessibilityLabel={t('fleetRail.search')} onPress={onSearch} />
            </Tip>
            <Tip title={t('fleetRail.newAgentHint')}>
                <OrbitIconButton icon="plus" size="sm" accessibilityLabel={t('fleetRail.newAgentHint')} onPress={newAgent} />
            </Tip>
        </View>
    );
}

function NeedsYouBlock() {
    const { theme } = useUnistyles();
    const { needsYou } = useFleetAttention();
    const hydration = useHydration();
    const [decided, setDecided] = React.useState<ReadonlySet<string>>(new Set());
    const onDecided = React.useCallback((id: string) => setDecided((prev) => new Set(prev).add(id)), []);
    const onDecideFailed = React.useCallback((id: string) => setDecided((prev) => { const next = new Set(prev); next.delete(id); return next; }), []);
    const shown = needsYou.filter((e) => !(e.pendingRequest && decided.has(e.pendingRequest.requestId)));
    if (hydration !== 'live' || shown.length === 0) return null;
    return (
        <View style={{ gap: theme.orbit.space[1], paddingBottom: theme.orbit.space[2] }}>
            <SectionLabel tone="needsYou" label={t('fleetRail.needsYouHeader', { count: shown.length })} />
            {shown.map((entry) => <DecisionRow key={entry.sessionId} entry={entry} onDecided={onDecided} onDecideFailed={onDecideFailed} />)}
        </View>
    );
}

function WorkspaceBlock({ entry, focused, now, pending, onDetails }: {
    entry: FleetWorkspace;
    focused: string | null;
    now: number;
    pending: boolean;
    onDetails: (workspace: RepoWorkspace) => void;
}) {
    const { theme } = useUnistyles();
    const { workspace, agents } = entry;
    const open = () => { if (agents.length > 0) focusSession(agents[0].sessionId); else onDetails(workspace); };
    return (
        <View testID={`workspace-${workspace.name}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: theme.orbit.space[1] }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <OrbitRow
                        leading={<OrbitIcon name="workspace" tone={entry.needsYouCount > 0 ? 'needsYou' : 'soft'} />}
                        title={workspace.name}
                        selected={agents.some((a) => a.sessionId === focused)}
                        onPress={open}
                        trailing={<OrbitText variant="micro" tone="faint">{agents.length}</OrbitText>}
                    />
                </View>
                <OrbitIconButton icon="info" size="sm" accessibilityLabel={t('repoWorkspaces.details', { name: workspace.name })} onPress={() => onDetails(workspace)} />
            </View>
            <View style={{ paddingLeft: theme.orbit.space[3] }}>
                {agents.map((agent) => (
                    <AgentRow key={agent.sessionId} agent={agent} selected={agent.sessionId === focused} now={now} pending={pending && !!agent.unresolved} />
                ))}
            </View>
        </View>
    );
}

function Projects({ agents, query }: { agents: FleetAgent[]; query: string }) {
    useRenderCount('FleetProjects');
    const { theme } = useUnistyles();
    const focused = useFocusedSessionId();
    const pending = useHydration() === 'cached';
    const now = useNow(true, 30_000);
    const workspaces = useRepoWorkspaces((s) => s.workspaces);
    const [details, setDetails] = React.useState<RepoWorkspace | null>(null);
    const [creating, setCreating] = React.useState<WorkspaceTarget | null>(null);
    const members = useMembership();
    const repos = React.useMemo(() => {
        const q = query.trim().toLowerCase();
        const matched = filterFleet(agents, query);
        const shown = q ? workspaces.filter((w) => w.name.toLowerCase().includes(q) || matched.some((a) => members.get(a.sessionId) === w.path)) : workspaces;
        return groupFleetByRepo(matched, shown, members, t('fleetRail.otherProject'));
    }, [agents, workspaces, members, query]);
    if (agents.length > 0 && repos.length === 0) {
        return <View style={{ padding: theme.orbit.space[3] }}><OrbitText variant="label" tone="soft">{t('fleetRail.noMatch')}</OrbitText></View>;
    }
    return (
        <>
            {repos.map((repo) => (
                <View key={repo.key} style={{ paddingBottom: theme.orbit.space[2] }}>
                    <SectionLabel
                        label={repo.label}
                        trailing={(
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.orbit.space[1] }}>
                                <OrbitText variant="micro" tone="faint">{repo.agents.length + repo.workspaces.reduce((n, w) => n + w.agents.length, 0)}</OrbitText>
                                {repo.repoPath ? (
                                    <OrbitIconButton icon="plus" size="sm" accessibilityLabel={t('repoWorkspaces.newWorkspaceIn', { repo: repo.label })} onPress={() => setCreating({ machineId: repo.machineId, repoPath: repo.repoPath })} />
                                ) : null}
                            </View>
                        )}
                    />
                    {repo.workspaces.map((entry) => (
                        <WorkspaceBlock key={entry.workspace.path} entry={entry} focused={focused} now={now} pending={pending} onDetails={setDetails} />
                    ))}
                    {(() => {
                        const tabs = groupByTab(repo.agents);
                        if (tabs.length < 2) {
                            return repo.agents.map((agent) => (
                                <AgentRow key={agent.sessionId} agent={agent} selected={agent.sessionId === focused} now={now} pending={pending && !!agent.unresolved} />
                            ));
                        }
                        return tabs.map((tab) => (
                            <View key={tab.tabId}>
                                <View style={{ paddingHorizontal: theme.orbit.space[3], paddingTop: theme.orbit.space[2], paddingBottom: theme.orbit.space[1] }}>
                                    <OrbitText variant="micro" tone="faint" weight="semibold" numberOfLines={1}>{tab.label || t('fleetRail.tabPosition', { n: tab.index + 1 })}</OrbitText>
                                </View>
                                {tab.agents.map((agent) => (
                                    <AgentRow key={agent.sessionId} agent={agent} selected={agent.sessionId === focused} now={now} pending={pending && !!agent.unresolved} />
                                ))}
                            </View>
                        ));
                    })()}
                </View>
            ))}
            <WorkspaceSheet workspace={details} onClose={() => setDetails(null)} onOpenAgent={(sessionId) => { focusSession(sessionId); }} />
            <NewWorkspaceSheet
                visible={!!creating}
                preferred={creating}
                onClose={() => setCreating(null)}
                onCreated={(workspace) => { setCreating(null); setDetails(workspace); }}
            />
        </>
    );
}

function Footer({ collapsed }: { collapsed: boolean }) {
    const { theme } = useUnistyles();
    const router = useRouter();
    const machines = useAllMachines();
    const online = machines.filter(isMachineOnline).length;
    const youSubtitle = machines.length === 0 ? t('fleetRail.machinesNone') : t('fleetRail.machinesOnline', { count: online });
    const openAgentLb = React.useCallback(() => {
        const { AgentLBDialog } = require('@/agent-lb/AgentLBDialog') as typeof import('@/agent-lb/AgentLBDialog');
        Modal.show({ component: AgentLBDialog });
    }, []);

    if (collapsed) {
        return (
            <View style={{ alignItems: 'center', gap: theme.orbit.space[1], paddingVertical: theme.orbit.space[2] }}>
                <Tip title={t('fleetRail.agentLb')}>
                    <OrbitIconButton icon="usage" accessibilityLabel={t('fleetRail.agentLb')} onPress={openAgentLb} />
                </Tip>
                <Tip title={t('fleetRail.you')}>
                    <OrbitIconButton icon="you" accessibilityLabel={t('fleetRail.you')} onPress={() => router.push('/settings')} />
                </Tip>
            </View>
        );
    }
    return (
        <View style={{ paddingBottom: theme.orbit.space[2] }}>
            <Hairline />
            <View style={{ paddingHorizontal: theme.orbit.space[2], paddingTop: theme.orbit.space[2], gap: theme.orbit.space[1] }}>
                <VoiceLine />
                {machines.map((m) => <MachineUpdateLine key={m.id} machineId={m.id} online={isMachineOnline(m)} />)}
                <OrbitRow leading={<OrbitIcon name="usage" tone="soft" />} title={t('fleetRail.agentLb')} subtitle={t('fleetRail.agentLbSubtitle')} height={44} onPress={openAgentLb} />
                <OrbitRow leading={<OrbitIcon name="you" tone="soft" />} title={t('fleetRail.you')} subtitle={youSubtitle} height={44} onPress={() => router.push('/settings')} />
            </View>
        </View>
    );
}

function CollapsedGlyph({ agent, selected, pending }: { agent: FleetAgent; selected: boolean; pending?: boolean }) {
    const { theme } = useUnistyles();
    const ref = useWebTitle<View>(agent.name);
    return (
        <View ref={ref} collapsable={false}>
            <OrbitPressable
                hover={!selected}
                onPress={() => { focusSession(agent.sessionId); }}
                accessibilityLabel={agent.name}
                style={{
                    width: 36,
                    height: 36,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: theme.orbit.radius.control,
                    backgroundColor: selected ? theme.orbit.colors.raisedHigh : 'transparent',
                }}
            >
                {pending ? <PendingGlyph /> : <StatusGlyph state={agent.state} />}
            </OrbitPressable>
        </View>
    );
}

export const FleetRail = React.memo(function FleetRail() {
    useRenderCount('FleetRail');
    const { theme } = useUnistyles();
    const styles = stylesheet;
    const router = useRouter();
    const [collapsed, setCollapsed] = useLocalSettingMutable('sidebarCollapsed');
    const agents = useFleetAgents();
    const focused = useFocusedSessionId();
    const { needsYou } = useFleetAttention();
    const hydration = useHydration();
    const hasWorkspaces = useRepoWorkspaces((s) => s.workspaces.length > 0);
    const [searchOpen, setSearchOpen] = React.useState(false);
    const [query, setQuery] = React.useState('');
    const rootRef = React.useRef<View | null>(null);

    React.useEffect(() => { startAgentsSync(); }, []);
    React.useEffect(() => { startLayoutSync(); }, []);
    React.useEffect(() => { startBrowserSync(); }, []);
    useWorkspacesFresh(hydration === 'live');

    const closeSearch = React.useCallback(() => { setSearchOpen(false); setQuery(''); }, []);
    useRailKeyboard(rootRef, () => {
        if (!searchOpen && !query) return false;
        closeSearch();
        return true;
    });

    const toggle = React.useCallback(() => setCollapsed(!collapsed), [collapsed, setCollapsed]);
    const sortedGlyphs = React.useMemo(() => flatOrder(agents), [agents]);

    return (
        <View ref={rootRef} style={styles.container}>
            <Header
                collapsed={collapsed}
                onToggle={toggle}
                searchOpen={searchOpen}
                onSearch={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            />
            {collapsed ? (
                <Animated.View key="collapsed" entering={FadeIn.duration(theme.orbit.motion.duration.move)} style={{ flex: 1 }}>
                    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ alignItems: 'center', gap: theme.orbit.space[1], paddingVertical: theme.orbit.space[2] }} showsVerticalScrollIndicator={false}>
                        {sortedGlyphs.map((agent) => <CollapsedGlyph key={agent.sessionId} agent={agent} selected={agent.sessionId === focused} pending={hydration === 'cached' && !!agent.unresolved} />)}
                    </ScrollView>
                    <Footer collapsed />
                </Animated.View>
            ) : (
                <Animated.View key="expanded" entering={FadeIn.duration(theme.orbit.motion.duration.move)} style={{ flex: 1 }}>
                    {searchOpen ? (
                        <View style={{ paddingHorizontal: theme.orbit.space[2], paddingBottom: theme.orbit.space[2] }}>
                            <OrbitField leading="search" placeholder={t('fleetRail.filterPlaceholder')} value={query} onChangeText={setQuery} autoFocus />
                        </View>
                    ) : null}
                    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: theme.orbit.space[2], paddingBottom: theme.orbit.space[3] }} showsVerticalScrollIndicator={false}>
                        <NeedsYouBlock />
                        {hydration === 'cold' ? (
                            <SkeletonFleet label={t('fleetRail.loadingFleet')} />
                        ) : agents.length === 0 && needsYou.length === 0 && !hasWorkspaces ? (
                            <View style={{ gap: theme.orbit.space[3], padding: theme.orbit.space[3], alignItems: 'flex-start' }}>
                                <OrbitText variant="label" tone="soft">{t('fleet.emptySubtitle')}</OrbitText>
                                <OrbitButton variant="secondary" size="sm" label={t('fleet.emptyAction')} onPress={() => router.navigate('/new')} />
                            </View>
                        ) : (
                            <Projects agents={agents} query={query} />
                        )}
                        <ParkedGroup />
                        <HiddenGroup />
                        <LoopsLine />
                    </ScrollView>
                    <Footer collapsed={false} />
                </Animated.View>
            )}
        </View>
    );
});

const stylesheet = StyleSheet.create((theme) => ({
    container: {
        flex: 1,
        backgroundColor: theme.orbit.colors.panel,
        borderRightWidth: StyleSheet.hairlineWidth,
        borderRightColor: theme.orbit.colors.hairline,
        overflow: 'hidden',
    },
}));

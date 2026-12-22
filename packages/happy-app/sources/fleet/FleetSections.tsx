import * as React from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';

import { archiveAgentCard, restoreAgentToTab } from '@/agents/agentControl';
import { matchesQuery } from '@/agents/agentSearch';
import { liveEpisodeSessionId } from '@/agents/agentFormat';
import { formatCountdownCoarse } from '@/loops/loopFormat';
import { startLoopsSync } from '@/loops/loopsSync';
import { useAllLoops } from '@/loops/loopsStore';
import { useNow } from '@/loops/useNow';
import { useMachineUpdate } from '@/components/MachineUpdateRow';
import { Modal } from '@/modal';
import {
    OrbitField, OrbitIcon, OrbitIconButton, OrbitPressable, OrbitRow, OrbitSheet, OrbitText, StatusGlyph, statusLabel,
} from '@/orbit';
import { tabLabel, usePanesStore } from '@/panes/panesStore';
import { useVoiceControl } from '@/realtime/useVoiceControl';
import { sessionDelete, sessionKill } from '@/sync/ops';
import { storage, useRealtimeStatus } from '@/sync/storage';
import { t } from '@/text';
import { fleetEnter, fleetExit, fleetLayout } from './fleetMotion';
import { fleetStateOf } from './fleetState';
import { useParkedAgents, type ParkedEntry } from './useFleet';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';

export function SectionLabel({ label, tone = 'soft', trailing, onPress, expanded, accessibilityLabel }: {
    label: string;
    tone?: 'soft' | 'needsYou';
    trailing?: React.ReactNode;
    onPress?: () => void;
    expanded?: boolean;
    accessibilityLabel?: string;
}) {
    const { theme } = useUnistyles();
    const body = (
        <>
            {expanded === undefined ? null : <OrbitIcon name={expanded ? 'chevronDown' : 'chevronRight'} size={12} tone="faint" />}
            <View style={{ flex: 1, minWidth: 0 }}>
                <OrbitText variant="micro" tone={tone} weight="semibold" uppercase numberOfLines={1}>{label}</OrbitText>
            </View>
            {trailing}
        </>
    );
    const style = {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.orbit.space[2],
        minHeight: 24,
        paddingHorizontal: theme.orbit.space[3],
        borderRadius: theme.orbit.radius.chip,
    } as const;
    if (!onPress) return <View style={style}>{body}</View>;
    return (
        <OrbitPressable onPress={onPress} hover accessibilityLabel={accessibilityLabel ?? label} style={style}>
            {body}
        </OrbitPressable>
    );
}

function CountWithAttention({ count, needsYou }: { count: number; needsYou: number }) {
    const { theme } = useUnistyles();
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.orbit.space[1] }}>
            {needsYou > 0 ? (
                <>
                    <StatusGlyph state="needsYou" size={8} />
                    <OrbitText variant="micro" tone="needsYou" weight="semibold">{needsYou}</OrbitText>
                </>
            ) : null}
            <OrbitText variant="micro" tone="faint">{count}</OrbitText>
        </View>
    );
}

const PARKED_SEARCH_THRESHOLD = 8;

function SpacePicker({ entry, onClose }: { entry: ParkedEntry | null; onClose: () => void }) {
    const { theme } = useUnistyles();
    const tabs = usePanesStore((s) => s.tabs);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    React.useEffect(() => { setBusy(false); setError(null); }, [entry?.card.id]);

    const card = entry?.card ?? null;
    const needsRevive = card ? liveEpisodeSessionId(card) === null : false;
    const homeName = card?.background?.homeTabName ?? null;

    const commit = async (target: { tabId: string } | { newTab: true }) => {
        if (!card) return;
        setBusy(true);
        setError(null);
        const result = await restoreAgentToTab(card, target);
        if (result.ok) { onClose(); return; }
        setBusy(false);
        setError(result.error ?? t('fleetRail.bringBackFailed'));
    };

    const hint = busy
        ? (needsRevive ? t('fleetRail.bringBackReviving') : t('fleetRail.bringBackWorking'))
        : homeName ? t('fleetRail.bringBackWasIn', { name: homeName })
        : needsRevive ? t('fleetRail.bringBackFinished') : null;

    return (
        <OrbitSheet visible={!!entry} onClose={onClose} title={t('fleetRail.bringBackTitle', { name: card?.name || t('sidebar.untitledAgent') })}>
            {hint ? <OrbitText variant="label" tone="soft">{hint}</OrbitText> : null}
            {error ? <OrbitText variant="label" tone="danger">{error}</OrbitText> : null}
            <View style={{ gap: theme.orbit.space[1], opacity: busy ? 0.5 : 1 }} pointerEvents={busy ? 'none' : 'auto'}>
                {tabs.map((tab, i) => (
                    <OrbitRow key={tab.id} title={tabLabel(tab, i)} leading={<OrbitIcon name="split" tone="soft" />} onPress={() => { void commit({ tabId: tab.id }); }} />
                ))}
                <OrbitRow title={t('fleetRail.newSpace')} leading={<OrbitIcon name="plus" tone="soft" />} onPress={() => { void commit({ newTab: true }); }} />
            </View>
        </OrbitSheet>
    );
}

async function closeParked(entry: ParkedEntry): Promise<void> {
    const name = entry.card.name || t('sidebar.untitledAgent');
    if (entry.state !== 'off') {
        const yes = await Modal.confirm(
            t('fleetRail.closeParkedTitle', { name }),
            t('fleetRail.closeParkedBody'),
            { confirmText: t('fleetRail.closeParkedConfirm'), cancelText: t('common.cancel'), destructive: true },
        );
        if (!yes) return;
    }
    const result = await archiveAgentCard(entry.card);
    if (!result.ok) Modal.alert(t('fleetRail.closeParkedFailed'), result.error || name);
}

export function ParkedGroup() {
    const { theme } = useUnistyles();
    const entries = useParkedAgents();
    const [expanded, setExpanded] = React.useState(false);
    const [query, setQuery] = React.useState('');
    const [picking, setPicking] = React.useState<ParkedEntry | null>(null);

    const searchable = entries.length > PARKED_SEARCH_THRESHOLD;
    const visible = React.useMemo(
        () => (searchable && query.trim() ? entries.filter((e) => matchesQuery(e.card, query)) : entries),
        [entries, query, searchable],
    );
    if (entries.length === 0) return null;
    const needsYou = entries.filter((e) => e.state === 'needsYou').length;

    return (
        <View>
            <SectionLabel
                label={t('fleetRail.parked')}
                expanded={expanded}
                onPress={() => setExpanded((v) => !v)}
                accessibilityLabel={`${t('fleetRail.parked')} ${entries.length}`}
                trailing={<CountWithAttention count={entries.length} needsYou={needsYou} />}
            />
            {expanded && searchable ? (
                <View style={{ paddingHorizontal: theme.orbit.space[2], paddingVertical: theme.orbit.space[1] }}>
                    <OrbitField leading="search" placeholder={t('fleetRail.searchParked')} value={query} onChangeText={setQuery} />
                </View>
            ) : null}
            {expanded ? visible.map((entry) => (
                <Animated.View key={entry.card.id} layout={fleetLayout} entering={fleetEnter} exiting={fleetExit} accessibilityLabel={entry.card.name || t('sidebar.untitledAgent')}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: theme.orbit.space[1] }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                            <OrbitRow
                                leading={<View style={{ width: theme.orbit.size.glyph + 8, alignItems: 'center' }}><StatusGlyph state={entry.state} /></View>}
                                title={entry.card.name || t('sidebar.untitledAgent')}
                                subtitle={statusLabel(entry.state)}
                                height={44}
                                onPress={() => setPicking(entry)}
                            />
                        </View>
                        <OrbitIconButton
                            icon="close"
                            size="sm"
                            haptic="refuse"
                            accessibilityLabel={t('fleetRail.closeParked', { name: entry.card.name || t('sidebar.untitledAgent') })}
                            onPress={() => { void closeParked(entry); }}
                        />
                    </View>
                </Animated.View>
            )) : null}
            <SpacePicker entry={picking} onClose={() => setPicking(null)} />
        </View>
    );
}

export function HiddenGroup() {
    const { theme } = useUnistyles();
    const router = useRouter();
    const activeTab = usePanesStore((s) => s.tabs.find((tab) => tab.id === s.activeTabId) ?? null);
    const sessions = storage((s) => s.sessions);
    storage((s) => s.unreadSessionIds);
    const [expanded, setExpanded] = React.useState(false);
    const [busyId, setBusyId] = React.useState<string | null>(null);

    const hidden = activeTab?.hiddenLeaves ?? [];
    if (!activeTab || hidden.length === 0) return null;
    const tabId = activeTab.id;
    const needsYou = hidden.filter((h) => fleetStateOf(h.leaf.sessionId) === 'needsYou').length;

    const performDelete = async (leafId: string, sessionId: string) => {
        setBusyId(leafId);
        try {
            if (sessions[sessionId]?.active) await sessionKill(sessionId).catch(() => {});
            const result = await sessionDelete(sessionId);
            if (!result.success) {
                Modal.alert(t('common.error'), result.message || t('sessionInfo.failedToDeleteSession'));
                return;
            }
            usePanesStore.getState().discardHiddenLeaf(tabId, leafId);
        } finally {
            setBusyId(null);
        }
    };
    const confirmDelete = (leafId: string, sessionId: string) => {
        Modal.alert(t('sessionInfo.deleteSession'), t('sessionInfo.deleteSessionWarning'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('sessionInfo.deleteSession'), style: 'destructive', onPress: () => { void performDelete(leafId, sessionId); } },
        ]);
    };

    return (
        <View>
            <SectionLabel
                label={t('fleetRail.hidden')}
                expanded={expanded}
                onPress={() => setExpanded((v) => !v)}
                accessibilityLabel={`${t('fleetRail.hidden')} ${hidden.length}`}
                trailing={<CountWithAttention count={hidden.length} needsYou={needsYou} />}
            />
            {expanded ? hidden.map(({ leaf }) => {
                const state = fleetStateOf(leaf.sessionId);
                const name = sessions[leaf.sessionId]?.metadata?.summary?.text || sessions[leaf.sessionId]?.metadata?.path?.split('/').filter(Boolean).pop() || t('sidebar.untitledAgent');
                return (
                    <Animated.View key={leaf.id} layout={fleetLayout} entering={fleetEnter} exiting={fleetExit} accessibilityLabel={t('fleetRail.unhide', { name })}>
                        <OrbitRow
                            leading={<View style={{ width: theme.orbit.size.glyph + 8, alignItems: 'center' }}><StatusGlyph state={state} /></View>}
                            title={name}
                            subtitle={statusLabel(state)}
                            height={44}
                            onPress={() => {
                                usePanesStore.getState().unhideLeaf(tabId, leaf.id);
                                navigateToWorkspaceSession(router, leaf.sessionId);
                            }}
                            trailing={(
                                <OrbitIconButton
                                    icon="close"
                                    size="sm"
                                    disabled={busyId === leaf.id}
                                    accessibilityLabel={t('fleetRail.discard', { name })}
                                    onPress={() => confirmDelete(leaf.id, leaf.sessionId)}
                                />
                            )}
                        />
                    </Animated.View>
                );
            }) : null}
        </View>
    );
}

export function LoopsLine() {
    const router = useRouter();
    const loops = useAllLoops();
    React.useEffect(() => { startLoopsSync(); }, []);
    const now = useNow(loops.length > 0, 30_000);
    if (loops.length === 0) return null;
    const armed = loops.filter((l) => l.state === 'armed');
    const next = armed
        .filter((l) => l.nextFireAt)
        .sort((a, b) => Date.parse(a.nextFireAt!) - Date.parse(b.nextFireAt!))[0];
    const title = armed.length > 0 && next
        ? t('fleetRail.loopsArmed', { count: armed.length, next: formatCountdownCoarse(next.nextFireAt, now) })
        : t('fleetRail.loopsCount', { count: loops.length });
    return <OrbitRow leading={<OrbitIcon name="loop" tone="soft" />} title={title} onPress={() => router.push('/loops')} />;
}

export function MachineUpdateLine({ machineId, online }: { machineId: string; online: boolean }) {
    const { state, apply } = useMachineUpdate(machineId, online);
    if (!online || (state.kind !== 'behind' && state.kind !== 'applying')) return null;
    return (
        <OrbitRow
            leading={<OrbitIcon name="machine" tone="core" />}
            title={state.kind === 'behind' ? t('fleetRail.machineUpdate', { count: state.count }) : t('sidebar.machineUpdating')}
            onPress={state.kind === 'behind' ? () => { void apply(); } : undefined}
        />
    );
}

export function VoiceLine() {
    const status = useRealtimeStatus();
    const voice = useVoiceControl();
    if (status === 'disconnected') return null;
    const title = voice.isConnecting ? t('fleetRail.voiceConnecting') : voice.isError ? t('fleetRail.voiceError') : t('fleetRail.voiceOn');
    return (
        <OrbitRow
            leading={<StatusGlyph state="working" />}
            title={title}
            onPress={() => voice.toggle()}
        />
    );
}

import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitButton, OrbitIcon, OrbitPressable, OrbitSheet, OrbitText, StatusGlyph } from '@/orbit';
import { focusSession } from '@/panes/commands';
import { tabLabel, usePanesStore, type Tab } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';
import { storage } from '@/sync/storage';
import { t } from '@/text';
import { groupLoops, type LoopSessionGroup } from '@/loops/loopGroups';
import { cancelLoop, pauseLoop, resumeLoop } from '@/loops/loopControl';
import { describeSchedule, formatCountdownLong, loopTitle } from '@/loops/loopFormat';
import { startLoopsSync } from '@/loops/loopsSync';
import { useAllLoops, type Loop } from '@/loops/loopsStore';
import { loopStatusState } from '@/loops/LoopRow';
import { useNow } from '@/loops/useNow';
import { useOpenAgent, useOpenHiddenAgent } from './usePhoneFleet';

export function loopSubline(loop: Loop, now: number): string {
    const schedule = describeSchedule(loop.schedule, now);
    switch (loop.state) {
        case 'paused': return `${schedule} · ${t('phone.loopPaused')}`;
        case 'exhausted':
        case 'cancelled': return `${schedule} · ${t('phone.loopFinished')}`;
        default: {
            const left = formatCountdownLong(loop.nextFireAt, now);
            return left ? `${schedule} · ${t('phone.loopNext', { time: left })}` : schedule;
        }
    }
}

export function LoopsTab({ bottomInset }: { bottomInset: number }) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const insets = useSafeAreaInsets();
    const loops = useAllLoops();
    const tabs = usePanesStore((s) => s.tabs);
    const sessions = storage((s) => s.sessions);
    const openAgent = useOpenAgent();
    const openHidden = useOpenHiddenAgent();
    const [expandedId, setExpandedId] = React.useState<string | null>(null);
    const [pendingCancel, setPendingCancel] = React.useState<Loop | null>(null);

    React.useEffect(() => { startLoopsSync(); }, []);
    const now = useNow(loops.length > 0, 1000);

    const { tabGroups, unassigned } = React.useMemo(() => groupLoops(loops, tabs, {
        agent: (sid) => sessions[sid]?.metadata?.summary?.text?.trim() || t('sidebar.untitledAgent'),
        tab: (tab, i) => tabLabel(tab as Tab, i),
    }), [loops, tabs, sessions]);

    const openGroup = (g: LoopSessionGroup) => {
        const tab = g.tabId ? usePanesStore.getState().tabs.find((x) => x.id === g.tabId) : undefined;
        if (!tab || !g.leafId) { focusSession(g.sessionId); return; }
        if (collectLeaves(tab.root).some((l) => l.id === g.leafId)) openAgent(tab.id, g.leafId, g.sessionId);
        else openHidden(tab.id, g.sessionId);
    };

    const renderAgent = (g: LoopSessionGroup) => (
        <View key={g.sessionId}>
            <OrbitPressable
                onPress={() => openGroup(g)}
                accessibilityRole="button"
                accessibilityLabel={g.agent}
                style={{ minHeight: o.size.touch, flexDirection: 'row', alignItems: 'center', gap: o.space[1], paddingHorizontal: o.space[3] }}
            >
                <OrbitText variant="label" tone="soft" weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{g.agent}</OrbitText>
                <OrbitIcon name="chevronRight" size={o.size.iconSmall} tone="faint" />
            </OrbitPressable>
            {g.loops.map((loop) => (
                <LoopItem
                    key={loop.id}
                    loop={loop}
                    now={now}
                    expanded={expandedId === loop.id}
                    onToggle={() => setExpandedId((id) => (id === loop.id ? null : loop.id))}
                    onCancel={() => setPendingCancel(loop)}
                />
            ))}
        </View>
    );

    const renderSpace = (key: string, label: string, groups: LoopSessionGroup[]) => (
        <View key={key} style={{ gap: o.space[1] }}>
            <View style={{ paddingHorizontal: o.space[3] }}>
                <OrbitText variant="micro" tone="soft" uppercase weight="semibold" numberOfLines={1}>{label}</OrbitText>
            </View>
            {groups.map(renderAgent)}
        </View>
    );

    return (
        <View style={{ flex: 1 }}>
            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingTop: insets.top + o.space[2], paddingHorizontal: o.space[4], paddingBottom: bottomInset + o.space[4], gap: o.space[4], flexGrow: 1 }}
                showsVerticalScrollIndicator={false}
            >
                <View style={{ minHeight: o.size.touch, justifyContent: 'center' }}>
                    <OrbitText variant="title" weight="semibold">{t('phone.tabLoops')}</OrbitText>
                </View>
                {loops.length === 0 ? (
                    <OrbitText variant="body" tone="soft">{t('phone.loopsEmpty')}</OrbitText>
                ) : (
                    <>
                        {tabGroups.map((tab) => renderSpace(tab.key, tab.label, tab.sessions))}
                        {unassigned.length > 0 ? renderSpace('other', t('fleetRail.otherGroup'), unassigned) : null}
                    </>
                )}
            </ScrollView>
            <OrbitSheet
                visible={!!pendingCancel}
                onClose={() => setPendingCancel(null)}
                title={pendingCancel ? t('phone.loopCancelTitle', { name: loopTitle(pendingCancel) }) : undefined}
            >
                <OrbitText variant="body" tone="soft">{t('phone.loopCancelMessage')}</OrbitText>
                <View style={{ flexDirection: 'row', gap: o.space[2], marginTop: o.space[1] }}>
                    <View style={{ flex: 1 }}>
                        <OrbitButton variant="secondary" size="lg" label={t('phone.loopKeep')} onPress={() => setPendingCancel(null)} />
                    </View>
                    <View style={{ flex: 1 }}>
                        <OrbitButton
                            variant="danger" size="lg" label={t('phone.loopCancel')}
                            onPress={() => {
                                const loop = pendingCancel;
                                setPendingCancel(null);
                                if (loop) { setExpandedId(null); void cancelLoop(loop); }
                            }}
                        />
                    </View>
                </View>
            </OrbitSheet>
        </View>
    );
}

function LoopItem({ loop, now, expanded, onToggle, onCancel }: {
    loop: Loop;
    now: number;
    expanded: boolean;
    onToggle: () => void;
    onCancel: () => void;
}) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const live = loop.state === 'armed' || loop.state === 'paused';
    const paused = loop.state === 'paused';
    return (
        <View>
            <OrbitPressable
                onPress={onToggle}
                haptic="selection"
                accessibilityRole="button"
                accessibilityLabel={loopTitle(loop)}
                style={{ minHeight: o.size.rowPhone, flexDirection: 'row', alignItems: 'center', gap: o.space[3], paddingHorizontal: o.space[3], paddingVertical: o.space[2] }}
            >
                <StatusGlyph state={loopStatusState(loop.state)} />
                <View style={{ flex: 1, minWidth: 0 }}>
                    <OrbitText variant="body" weight="semibold" numberOfLines={1}>{loopTitle(loop)}</OrbitText>
                    <OrbitText variant="label" tone="soft" numberOfLines={1}>{loopSubline(loop, now)}</OrbitText>
                </View>
            </OrbitPressable>
            {expanded ? (
                <View style={{ marginHorizontal: o.space[3], marginBottom: o.space[2], padding: o.space[3], gap: o.space[3], borderRadius: o.radius.control, backgroundColor: o.colors.raised }}>
                    <View style={{ gap: 2 }}>
                        <OrbitText variant="micro" tone="faint" uppercase weight="semibold">{t('phone.loopPrompt')}</OrbitText>
                        <OrbitText variant="label" selectable>{loop.prompt}</OrbitText>
                    </View>
                    <OrbitText variant="label" tone="soft">{t('phone.loopFires', { count: loop.fireCount, max: loop.maxFires })}</OrbitText>
                    {live ? (
                        <View style={{ flexDirection: 'row', gap: o.space[2] }}>
                            <OrbitButton
                                variant="secondary" size="md"
                                label={paused ? t('phone.loopResume') : t('phone.loopPause')}
                                onPress={() => { void (paused ? resumeLoop(loop) : pauseLoop(loop)); }}
                            />
                            <OrbitButton variant="danger" size="md" haptic={false} label={t('phone.loopCancel')} onPress={onCancel} />
                        </View>
                    ) : null}
                </View>
            ) : null}
        </View>
    );
}

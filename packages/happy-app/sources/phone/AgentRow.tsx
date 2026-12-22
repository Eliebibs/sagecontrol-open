import * as React from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, SlideOutLeft, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { haptic, moveTiming, OrbitIcon, OrbitIconButton, OrbitPressable, OrbitRow, OrbitText, PendingGlyph, StatusGlyph, statusLabel } from '@/orbit';
import { modelShortLabel } from '@/stage/modeChipLabel';
import { findCardForSession } from '@/agents/sessionCard';
import { agentsStore } from '@/agents/agentsStore';
import { outcomeLine } from '@/components/fleetAttention';
import { formatAgo } from '@/fleet/fleetModel';
import { storage } from '@/sync/storage';
import { t } from '@/text';
import { rowSubtitle, type FleetRow } from './fleetList';
import { clampRowSwipe, pastDismissThreshold, ROW_DELETE_REVEAL, rowSwipeOutcome, SWIPE_RETURN_SPRING } from './swipe';

export interface AgentRowProps {
    row: FleetRow;
    pending: boolean;
    now: number;
    expanded: boolean;
    selecting: boolean;
    selected: boolean;
    awaitingConfirm: boolean;
    onOpen: (row: FleetRow) => void;
    onMenu: (row: FleetRow) => void;
    onToggleInfo: (row: FleetRow) => void;
    onToggleSelect: (row: FleetRow) => void;
    onRequestDelete: (row: FleetRow) => void;
}

const sameRow = (a: FleetRow, b: FleetRow) =>
    a.sessionId === b.sessionId && a.leafId === b.leafId && a.tabId === b.tabId && a.name === b.name && a.project === b.project
    && a.state === b.state && a.updatedAt === b.updatedAt && a.fromCache === b.fromCache && a.unresolved === b.unresolved;

export const AgentRow = React.memo(AgentRowView, (a, b) =>
    sameRow(a.row, b.row) && a.pending === b.pending && a.now === b.now && a.expanded === b.expanded && a.selecting === b.selecting
    && a.selected === b.selected && a.awaitingConfirm === b.awaitingConfirm && a.onOpen === b.onOpen && a.onMenu === b.onMenu
    && a.onToggleInfo === b.onToggleInfo && a.onToggleSelect === b.onToggleSelect && a.onRequestDelete === b.onRequestDelete);

function AgentRowView(p: AgentRowProps) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const s = theme.orbit.space;
    const { row } = p;
    const unresolved = p.pending && !!row.unresolved;

    const x = useSharedValue(0);
    const width = useSharedValue(0);
    const crossed = useSharedValue(0);
    const openAtStart = useSharedValue(false);
    const swipeEnabled = !p.selecting && !unresolved;

    const wasAwaiting = React.useRef(false);
    React.useEffect(() => {
        if (wasAwaiting.current && !p.awaitingConfirm) {
            x.value = withSpring(0, SWIPE_RETURN_SPRING);
            crossed.value = 0;
        }
        wasAwaiting.current = p.awaitingConfirm;
    }, [p.awaitingConfirm, x, crossed]);
    React.useEffect(() => {
        if (p.selecting) { x.value = withSpring(0, SWIPE_RETURN_SPRING); crossed.value = 0; }
    }, [p.selecting, x, crossed]);

    const requestDelete = React.useCallback(() => { p.onRequestDelete(row); }, [p.onRequestDelete, row]);
    const rest = React.useCallback(() => { x.value = withSpring(0, SWIPE_RETURN_SPRING); crossed.value = 0; }, [x, crossed]);

    const pan = Gesture.Pan()
        .enabled(swipeEnabled)
        .activeOffsetX([-12, 12])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
            const tx = e.translationX + (openAtStart.value ? -ROW_DELETE_REVEAL : 0);
            x.value = clampRowSwipe(tx, width.value);
            const past = pastDismissThreshold(tx, width.value);
            if (past !== (crossed.value === 1)) {
                crossed.value = past ? 1 : 0;
                if (past) runOnJS(haptic)('threshold');
            }
        })
        .onBegin(() => { openAtStart.value = x.value < -ROW_DELETE_REVEAL / 2; })
        .onEnd((e) => {
            const tx = e.translationX + (openAtStart.value ? -ROW_DELETE_REVEAL : 0);
            const outcome = rowSwipeOutcome(tx, width.value);
            if (outcome === 'delete') {
                x.value = withTiming(-width.value * 0.4, moveTiming());
                runOnJS(requestDelete)();
            } else if (outcome === 'reveal') {
                x.value = withSpring(-ROW_DELETE_REVEAL, SWIPE_RETURN_SPRING);
                crossed.value = 0;
            } else {
                x.value = withSpring(0, SWIPE_RETURN_SPRING);
                crossed.value = 0;
            }
        });
    const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
    const deepen = useAnimatedStyle(() => ({ opacity: withTiming(crossed.value, { duration: theme.orbit.motion.duration.tap }) }));
    const onLayout = (e: LayoutChangeEvent) => { width.value = e.nativeEvent.layout.width; };

    const subtitle = unresolved ? t('fleetRail.syncing') : rowSubtitle(row.project, statusLabel(row.state), formatAgo(row.updatedAt, p.now));

    return (
        <Animated.View exiting={SlideOutLeft.duration(theme.orbit.motion.duration.move)}>
            <View onLayout={onLayout} style={{ overflow: 'hidden', borderRadius: theme.orbit.radius.control }}>
                {swipeEnabled ? (
                    <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.dangerMuted, alignItems: 'flex-end', justifyContent: 'center' }}>
                        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.dangerMuted }, deepen]} />
                        <OrbitPressable
                            onPress={requestDelete}
                            haptic={false}
                            accessibilityLabel={t('phone.delete')}
                            style={{ width: ROW_DELETE_REVEAL, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 2 }}
                        >
                            <OrbitIcon name="close" tone="danger" />
                            <OrbitText variant="micro" tone="danger" weight="semibold">{t('phone.delete')}</OrbitText>
                        </OrbitPressable>
                    </View>
                ) : null}
                <GestureDetector gesture={pan}>
                    <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.space }, slide]}>
                        {p.selecting ? (
                            <Animated.View entering={FadeIn.duration(theme.orbit.motion.duration.tap)} exiting={FadeOut.duration(theme.orbit.motion.duration.tap)} style={{ paddingLeft: s[3] }}>
                                <OrbitPressable
                                    onPress={() => p.onToggleSelect(row)}
                                    accessibilityLabel={t('phone.selectAgent', { name: row.name })}
                                    accessibilityRole="checkbox"
                                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                                    style={{
                                        width: 24, height: 24, borderRadius: theme.orbit.radius.round, alignItems: 'center', justifyContent: 'center',
                                        borderWidth: p.selected ? 0 : 1.5, borderColor: c.hairlineStrong,
                                        backgroundColor: p.selected ? c.core : 'transparent',
                                    }}
                                >
                                    {p.selected ? <OrbitIcon name="check" size={theme.orbit.size.iconSmall} tone="onCore" /> : null}
                                </OrbitPressable>
                            </Animated.View>
                        ) : null}
                        <View style={{ flex: 1, minWidth: 0 }}>
                            <OrbitRow
                                leading={p.selecting ? undefined : <Animated.View key={unresolved ? 'pending' : row.state} entering={FadeIn.duration(theme.orbit.motion.duration.tap)}>{unresolved ? <PendingGlyph /> : <StatusGlyph state={row.state} />}</Animated.View>}
                                title={row.name}
                                subtitle={subtitle}
                                onPress={() => (p.selecting ? p.onToggleSelect(row) : p.onOpen(row))}
                                onLongPress={p.selecting ? undefined : () => p.onMenu(row)}
                                haptic={p.selecting ? false : undefined}
                            />
                        </View>
                        {p.selecting ? null : (
                            <OrbitIconButton icon="info" active={p.expanded} accessibilityLabel={t('phone.rowInfo')} onPress={() => p.onToggleInfo(row)} />
                        )}
                    </Animated.View>
                </GestureDetector>
            </View>
            {p.expanded && !p.selecting ? <InfoPanel sessionId={row.sessionId} /> : null}
        </Animated.View>
    );
}

function InfoPanel({ sessionId }: { sessionId: string }) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const cards = agentsStore((st) => st.cards);
    const session = storage((st) => st.sessions[sessionId]);
    const card = React.useMemo(() => findCardForSession(Object.values(cards), sessionId), [cards, sessionId]);
    const charter = card?.charter?.trim() ?? '';
    const upTo = outcomeLine(card, null, null);
    const model = modelShortLabel(session?.modelMode ?? session?.metadata?.currentModelCode, '—');
    const machine = session?.metadata?.host || '—';

    const line = (label: string, value: string, soft?: boolean) => (
        <View style={{ gap: 2 }}>
            <OrbitText variant="micro" tone="faint" uppercase weight="semibold">{label}</OrbitText>
            <OrbitText variant="label" tone={soft ? 'soft' : 'ink'}>{value}</OrbitText>
        </View>
    );

    return (
        <Animated.View
            entering={FadeIn.duration(theme.orbit.motion.duration.move)}
            exiting={FadeOut.duration(theme.orbit.motion.duration.tap)}
            style={{ marginHorizontal: s[3], marginTop: s[1], marginBottom: s[2], padding: s[3], gap: s[3], borderRadius: theme.orbit.radius.control, backgroundColor: theme.orbit.colors.raised }}
        >
            {line(t('phone.infoOwns'), charter || t('phone.noCharter'), !charter)}
            {line(t('phone.infoUpTo'), upTo || t('phone.noDigest'), !upTo)}
            <View style={{ flexDirection: 'row', gap: s[5] }}>
                <View style={{ flex: 1 }}>{line(t('phone.infoModel'), model)}</View>
                <View style={{ flex: 1 }}>{line(t('phone.infoMachine'), machine)}</View>
            </View>
        </Animated.View>
    );
}

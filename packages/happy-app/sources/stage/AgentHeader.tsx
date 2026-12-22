import { useRenderCount } from '@/dev/renderCount';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUnistyles } from 'react-native-unistyles';

import Animated from 'react-native-reanimated';
import {
    Glass, Hairline, OrbitButton, OrbitIcon, OrbitIconButton, OrbitKbd, OrbitPopover, OrbitPressable, OrbitText, StatusGlyph, StatusWord, useBreathe,
} from '@/orbit';
import { toggleVoiceSession } from '@/realtime/voiceControl';
import { agentsStore } from '@/agents/agentsStore';
import { sessionOwners } from '@/agents/sessionCard';
import { useSessionAlerts } from '@/agents/agentAlerts';
import { backgroundPaneSession, setAgentImmortalById } from '@/agents/agentControl';

async function parkOrExplain(sessionId: string): Promise<void> {
    const result = await backgroundPaneSession(sessionId);
    if (!result.ok) {
        Modal.alert(t('stage.header.parkFailedTitle'), result.error || t('stage.header.parkFailedBody'));
    }
}
import { useSessionBackground, useSessionImmortal } from '@/agents/sessionImmortal';
import { cardDisplayName, agentRowIdentity } from '@/components/fleetAttention';
import { setInspectorOpen, toggleInspector, useInspectorOpen } from '@/components/CommandPalette/inspectorState';
import { Modal } from '@/modal';
import { collectLeaves } from '@/panes/paneTree';
import { closePaneAndStopSession } from '@/panes/closePane';
import { PaneGrip, type PaneChrome } from './PaneRow';
import { usePanesStore } from '@/panes/panesStore';
import { usePaneFocus } from '@/panes/paneFocusStore';
import { splitWithNewSession } from '@/panes/splitWithNewSession';
import { projectLabel } from '@/agents/agentSearch';
import { useAgentGoal } from '@/-session/useAgentGoal';
import { stopSession } from '@/-session/stopSession';
import { AgentGoalBar } from '@/components/AgentGoalBar';
import { useSessionQuickActions } from '@/hooks/useSessionQuickActions';
import { isRigMetadata, rigCanAbort, getRigActivityIndicators } from '@/sync/rig';
import { storage, useMachine, useSession, useSessionMessages } from '@/sync/storage';
import type { Session } from '@/sync/storageTypes';
import { t } from '@/text';
import { useSessionStatus } from '@/utils/sessionUtils';
import { detectRunningSubagents } from '@/subagents/subagentDetect';

import { joinSubtitle, pathBasename, statusDetail } from './headerModel';
import { MenuDivider, MenuItem } from './Menu';
import { openFeedback } from '@/feedback/feedbackController';
import { useAgentState } from './useAgentState';

export const AGENT_HEADER_HEIGHT = 52;

function VoiceButton({ sessionId, compact }: { sessionId: string; compact: boolean }) {
    const { theme } = useUnistyles();
    const status = storage((st) => st.realtimeStatus);
    const live = status === 'connected';
    const connecting = status === 'connecting';
    const breathe = useBreathe(live || connecting);
    const onPress = React.useCallback(() => { void toggleVoiceSession(sessionId); }, [sessionId]);

    if (compact) {
        return (
            <Animated.View style={live || connecting ? breathe : undefined}>
                <OrbitIconButton
                    icon="voice"
                    size="lg"
                    active={live || connecting}
                    haptic={live ? 'refuse' : 'confirm'}
                    accessibilityLabel={live ? t('stage.header.voiceEnd') : t('stage.header.voiceStart')}
                    onPress={onPress}
                />
            </Animated.View>
        );
    }
    if (!live && !connecting) {
        return <OrbitButton variant="secondary" size="sm" icon="voice" label={t('stage.header.voice')} haptic="confirm" accessibilityLabel={t('stage.header.voiceStart')} onPress={onPress} />;
    }
    const c = theme.orbit.colors;
    return (
        <OrbitPressable
            onPress={onPress}
            haptic="refuse"
            accessibilityLabel={t('stage.header.voiceEnd')}
            style={{
                height: 28,
                paddingHorizontal: 10,
                borderRadius: theme.orbit.radius.control,
                backgroundColor: c.core,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.orbit.space[2],
            }}
        >
            <Animated.View style={[breathe, { width: 6, height: 6, borderRadius: theme.orbit.radius.round, backgroundColor: c.onCore }]} />
            <OrbitText variant="label" weight="semibold" tone="onCore" numberOfLines={1}>{t('stage.header.voiceLive')}</OrbitText>
        </OrbitPressable>
    );
}

function useSubAgentCount(sessionId: string, session: Session): number {
    const { messages } = useSessionMessages(sessionId);
    return React.useMemo(() => {
        const rig = getRigActivityIndicators(session.metadata).find((i) => i.key === 'subagents');
        if (rig) return rig.count;
        return detectRunningSubagents(messages, session.thinking === true).length;
    }, [messages, session.thinking, session.metadata]);
}

export function AgentHeader({ sessionId, modelLabel, charter, onBack, onOpenInspector, compact = false, paneChrome }: {
    sessionId: string;
    modelLabel?: string | null;
    charter?: string | null;
    onBack?: () => void;
    onOpenInspector?: () => void;
    compact?: boolean;
    paneChrome?: PaneChrome;
}) {
    useRenderCount('AgentHeader');
    const session = useSession(sessionId);
    if (!session) return null;
    return <AgentHeaderBody session={session} modelLabel={modelLabel} charter={charter} onBack={onBack} onOpenInspector={onOpenInspector} compact={compact} paneChrome={paneChrome} />;
}

function AgentHeaderBody({ session, modelLabel, charter, onBack, onOpenInspector, compact, paneChrome }: {
    session: Session;
    modelLabel?: string | null;
    charter?: string | null;
    onBack?: () => void;
    onOpenInspector?: () => void;
    compact: boolean;
    paneChrome?: PaneChrome;
}) {
    const sessionId = session.id;
    const [headerWidth, setHeaderWidth] = React.useState(0);
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const isWeb = Platform.OS === 'web';
    const state = useAgentState(sessionId);
    const status = useSessionStatus(session);
    const machine = useMachine(session.metadata?.machineId ?? '');
    const inspectorOpen = useInspectorOpen();
    const quick = useSessionQuickActions(session);
    const immortal = useSessionImmortal(sessionId);
    const background = useSessionBackground(sessionId);
    const { goal, inFlight, onAction } = useAgentGoal(sessionId, session);
    const subAgents = useSubAgentCount(sessionId, session);
    const dismissed = storage((st) => st.localSettings.sessionDismissedAlerts?.[sessionId]);
    const hasUnread = quick.hasUnread;

    const projectPath = session.metadata?.path ?? '';
    const project = projectPath ? projectLabel(projectPath, session.metadata?.homeDir ?? undefined) : '';
    const identity = agentRowIdentity({
        cardName: agentsStore((s) => cardDisplayName(sessionOwners(s.cards, sessionId)[0], pathBasename(projectPath))),
        summary: session.metadata?.summary?.text,
        project,
    });
    const displayName = identity.name;
    const machineName = machine?.metadata?.displayName || machine?.metadata?.host || session.metadata?.host || '';

    const detail = statusDetail(status.state, status.statusText, status.shouldShowStatus, t('status.working'));
    const subtitle = joinSubtitle(compact ? [
        detail,
        pathBasename(projectPath) || project,
    ] : [
        detail,
        pathBasename(projectPath) || project,
        machineName,
        modelLabel,
        subAgents > 0 ? t('stage.header.subAgents', { count: subAgents }) : null,
    ]);

    const canStop = rigCanAbort(session.metadata) && status.isConnected
        && (status.state === 'thinking' || (isWeb && status.state === 'waiting'));
    const showStop = canStop && session.thinking === true;
    const [stopping, setStopping] = React.useState(false);
    const onStop = React.useCallback(async () => {
        setStopping(true);
        try { await stopSession(sessionId, isRigMetadata(session.metadata)); } catch (e) { console.error('Stop failed', e); }
        setStopping(false);
    }, [sessionId, session.metadata]);

    const moreAnchor = React.useRef<View>(null);
    const [moreOpen, setMoreOpen] = React.useState(false);
    const close = () => setMoreOpen(false);
    const run = (fn: () => void) => () => { close(); fn(); };

    const alertCount = useSessionAlerts(sessionId).length;
    const reshowAlerts = () => {
        const cur = storage.getState().localSettings.sessionDismissedAlerts ?? {};
        if (!cur[sessionId]?.length) return;
        const { [sessionId]: _cleared, ...rest } = cur;
        storage.getState().applyLocalSettings({ sessionDismissedAlerts: rest });
    };

    const renameSpace = React.useCallback(async () => {
        const st = usePanesStore.getState();
        const tab = st.tabs.find((candidate) => collectLeaves(candidate.root).some((l) => l.sessionId === sessionId));
        if (!tab) return;
        const next = await Modal.prompt(t('stage.space.rename'), undefined, {
            placeholder: t('stage.space.rename'),
            defaultValue: tab.name ?? '',
            cancelText: t('common.cancel'),
            confirmText: t('common.save'),
        });
        const name = next?.trim();
        if (name) st.renameTab(tab.id, name);
    }, [sessionId]);

    const openDetails = () => {
        if (compact || !isWeb) { quick.openDetails(); return; }
        storage.getState().applyLocalSettings({ inspectorPanel: 'info' });
        setInspectorOpen(true);
    };

    const quickById = new Map(quick.actionItems.map((item) => [item.id, item]));
    const duplicateItem = quickById.get('duplicate');
    const copyItem = quickById.get('copy-metadata');
    const copyLogsItem = quickById.get('copy-metadata-and-logs');
    const archiveItem = quickById.get('archive');

    const [cardOpen, setCardOpen] = React.useState(false);
    const hoverTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const hoverIn = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => setCardOpen(true), 220); };
    const hoverOut = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = null; setCardOpen(false); };
    React.useEffect(() => () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); }, []);

    const inPane = isWeb && !compact && !!paneChrome;
    const focus = usePaneFocus();
    const canFocus = isWeb && !compact && !!focus;
    const lifted = canFocus && focus.focused;
    const tight = inPane && headerWidth > 0 && headerWidth < 520;
    const titlePress = compact || !isWeb ? () => router.push(`/session/${sessionId}/info`) : undefined;

    return (
        <View style={{ zIndex: 20, backgroundColor: theme.orbit.colors.space, paddingTop: Platform.OS === 'web' ? 0 : insets.top }}>
            <View
                onLayout={(e) => setHeaderWidth(Math.round(e.nativeEvent.layout.width))}
                style={{
                    minHeight: AGENT_HEADER_HEIGHT,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: s[2],
                    paddingVertical: s[1] + s[1] / 2,
                    paddingLeft: onBack ? s[2] : s[4],
                    paddingRight: s[2],
                }}
            >
                {onBack ? <OrbitIconButton icon="back" accessibilityLabel={t('common.back')} onPress={onBack} /> : null}
                {inPane && paneChrome && !lifted ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[1], marginLeft: -s[2] }}>
                        <PaneGrip leafId={paneChrome.leafId} />
                        {paneChrome.number !== null ? <OrbitKbd>{String(paneChrome.number)}</OrbitKbd> : null}
                    </View>
                ) : null}
                <View style={{ flex: 1, minWidth: 0, gap: 0 }}>
                    <Pressable
                        onPress={titlePress}
                        disabled={!titlePress}
                        onHoverIn={isWeb && !compact ? hoverIn : undefined}
                        onHoverOut={isWeb && !compact ? hoverOut : undefined}
                        accessibilityRole={titlePress ? 'button' : undefined}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: s[2] }}
                    >
                        <StatusGlyph state={state} size={theme.orbit.size.glyph} />
                        <OrbitText variant="head" weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{displayName}</OrbitText>
                    </Pressable>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[1], paddingLeft: theme.orbit.size.glyph + s[2] }}>
                        <StatusWord state={state} />
                        {subtitle ? (
                            <View style={{ flexShrink: 1, minWidth: 0 }}>
                                <OrbitText variant="label" tone="soft" numberOfLines={1}>{`· ${subtitle}`}</OrbitText>
                            </View>
                        ) : null}
                    </View>
                    {goal ? (
                        <View style={{ paddingLeft: theme.orbit.size.glyph + s[2] }}>
                            <AgentGoalBar goal={goal} onAction={onAction} inFlightAction={inFlight} />
                        </View>
                    ) : null}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[1] }}>
                    {showStop ? (
                        <OrbitIconButton icon="stop" tone="danger" haptic="refuse" disabled={stopping} accessibilityLabel={t('stage.header.stop')} onPress={() => { void onStop(); }} />
                    ) : null}
                    {status.isConnected && !tight ? <VoiceButton sessionId={sessionId} compact={compact || !isWeb || (headerWidth > 0 && headerWidth < 460)} /> : null}
                    {tight ? null : (
                        <OrbitIconButton
                            icon="inspector"
                            active={!onOpenInspector && inspectorOpen}
                            accessibilityLabel={t('stage.header.inspector')}
                            onPress={onOpenInspector ?? (() => toggleInspector())}
                        />
                    )}
                    <View ref={moreAnchor} collapsable={false}>
                        <OrbitIconButton icon="more" active={moreOpen} accessibilityLabel={t('stage.header.more')} onPress={() => setMoreOpen((v) => !v)} />
                    </View>
                    {canFocus ? (
                        <OrbitIconButton
                            icon={lifted ? 'unfocus' : 'focus'}
                            active={lifted}
                            accessibilityLabel={lifted ? t('stage.header.exitFocus') : t('stage.header.focus')}
                            onPress={focus.toggle}
                        />
                    ) : null}
                    {inPane && paneChrome && !lifted ? (
                        <OrbitIconButton icon="close" accessibilityLabel={t('paneChrome.closePane')} onPress={() => closePaneAndStopSession(paneChrome.leafId)} />
                    ) : null}
                </View>
            </View>
            {inPane && paneChrome?.focused
                ? <View style={{ height: 1, alignSelf: 'stretch', backgroundColor: theme.orbit.colors.core }} />
                : <Hairline />}

            {cardOpen && (identity.name || charter) ? (
                <View pointerEvents="none" style={{ position: 'absolute', top: AGENT_HEADER_HEIGHT - s[1], left: s[4], maxWidth: 420, zIndex: 30 }}>
                    <Glass radius="card" style={{ padding: s[3], gap: s[1] }}>
                        <OrbitText variant="label" weight="semibold">{displayName}</OrbitText>
                        {charter && charter !== identity.name ? (
                            <>
                                <OrbitText variant="micro" tone="faint" uppercase weight="semibold">{t('chatHeader.charter')}</OrbitText>
                                <OrbitText variant="label" tone="soft">{charter}</OrbitText>
                            </>
                        ) : null}
                    </Glass>
                </View>
            ) : null}

            <OrbitPopover anchor={moreAnchor} visible={moreOpen} onClose={close} placement="bottom-end">
                <View style={{ minWidth: 232 }}>
                    {tight ? <MenuItem icon="inspector" label={t('stage.header.inspector')} onPress={run(onOpenInspector ?? (() => toggleInspector()))} /> : null}
                    <MenuItem icon="info" label={t('profile.details')} onPress={run(openDetails)} />
                    {hasUnread
                        ? <MenuItem icon="check" label={t('stage.header.markRead')} onPress={run(() => storage.getState().markSessionRead(sessionId))} />
                        : <MenuItem icon="inbox" label={t('sidebar.markUnread')} onPress={run(quick.markUnread)} />}
                    <MenuDivider />
                    {background && !background.enabled ? (
                        <MenuItem icon="hide" label={t('stage.header.parkHint')} onPress={run(() => { void parkOrExplain(sessionId); })} />
                    ) : null}
                    {immortal ? (
                        <MenuItem
                            icon="pin"
                            label={immortal.enabled ? t('stage.header.persistentOn') : t('stage.header.persistentOff')}
                            selected={immortal.enabled}
                            onPress={run(() => { void setAgentImmortalById(immortal.cardId, immortal.machineId, !immortal.enabled); })}
                        />
                    ) : null}
                    {isWeb && !compact ? (
                        <>
                            <MenuItem icon="rename" label={t('stage.header.renameSpace')} onPress={run(() => { void renameSpace(); })} />
                            <MenuItem icon="split" label={t('stage.header.splitRight')} kbd="⌘D" onPress={run(() => { void splitWithNewSession('row'); })} />
                            <MenuItem icon="split" label={t('stage.header.splitDown')} kbd="⇧⌘D" onPress={run(() => { void splitWithNewSession('column'); })} />
                        </>
                    ) : null}
                    <MenuDivider />
                    {duplicateItem ? <MenuItem icon="split" label={t('stage.header.branch')} onPress={run(duplicateItem.onPress)} /> : null}
                    {alertCount > 0 ? (
                        <MenuItem icon="warning" label={t('stage.header.showAlerts')} hint={dismissed?.length ? String(dismissed.length) : undefined} onPress={run(reshowAlerts)} />
                    ) : null}
                    {goal?.capabilities?.clear ? (
                        <MenuItem icon="close" label={t('components.agentGoalBar.clearGoal')} onPress={run(() => { void onAction('clear'); })} />
                    ) : null}
                    <MenuItem icon="warning" label={t('home.sendFeedback')} onPress={run(() => { setTimeout(() => { void openFeedback(); }, theme.orbit.motion.duration.enter); })} />
                    {copyItem ? <MenuItem icon="terminal" label={copyItem.label} onPress={run(copyItem.onPress)} /> : null}
                    {copyLogsItem ? <MenuItem icon="terminal" label={copyLogsItem.label} onPress={run(copyLogsItem.onPress)} /> : null}
                    {archiveItem ? (
                        <>
                            <MenuDivider />
                            <MenuItem icon="archive" tone="danger" label={t('stage.header.archive')} onPress={run(archiveItem.onPress)} />
                        </>
                    ) : null}
                </View>
            </OrbitPopover>
        </View>
    );
}

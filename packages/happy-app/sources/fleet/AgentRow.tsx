import * as React from 'react';
import { useRenderCount } from '@/dev/renderCount';
import { Platform, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { backgroundPaneSession } from '@/agents/agentControl';
import { OrbitRow, PendingGlyph, StatusGlyph, moveTiming, statusLabel } from '@/orbit';
import { focusSession } from '@/panes/commands';
import { closePaneWithConfirm } from '@/panes/confirmClose';
import { collectLeaves } from '@/panes/paneTree';
import { usePanesStore } from '@/panes/panesStore';
import { storage } from '@/sync/storage';
import { t } from '@/text';
import { formatAgo, type FleetAgent } from './fleetModel';
import { fleetEnter, fleetExit, fleetLayout, glyphSwap } from './fleetMotion';
import { FleetMenu, type FleetMenuItem } from './FleetMenu';

export function addAgentToActiveSpace(agent: FleetAgent): void {
    const store = usePanesStore.getState();
    const target = store.activeTabId;
    if (!target) { focusSession(agent.sessionId); return; }
    if (agent.tabId !== target) {
        store.detachSessionPane(agent.sessionId);
        usePanesStore.getState().addPaneToTab(target, agent.sessionId);
    }
    focusSession(agent.sessionId);
}

function isMeta(event: unknown): boolean {
    const e = event as { metaKey?: boolean; nativeEvent?: { metaKey?: boolean } } | undefined;
    return !!(e?.metaKey || e?.nativeEvent?.metaKey);
}

function GlyphSlot({ state, pending }: { state: FleetAgent['state']; pending?: boolean }) {
    const { theme } = useUnistyles();
    return (
        <View style={{ width: theme.orbit.size.glyph + 8, height: theme.orbit.size.glyph + 8, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View key={pending ? 'pending' : state} entering={glyphSwap}>
                {pending ? <PendingGlyph /> : <StatusGlyph state={state} />}
            </Animated.View>
        </View>
    );
}

export const AgentRow = React.memo(function AgentRow({ agent, selected, now, pending }: {
    agent: FleetAgent;
    pending?: boolean;
    selected: boolean;
    now: number;
}) {
    useRenderCount('AgentRow');
    const { theme } = useUnistyles();
    const anchor = React.useRef<View | null>(null);
    const [menuOpen, setMenuOpen] = React.useState(false);

    const flash = useSharedValue(0);
    const prev = React.useRef(agent.state);
    React.useEffect(() => {
        if (prev.current !== 'needsYou' && agent.state === 'needsYou') {
            flash.value = 1;
            flash.value = withTiming(0, moveTiming());
        }
        prev.current = agent.state;
    }, [agent.state]);
    const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

    React.useEffect(() => {
        if (Platform.OS !== 'web') return;
        const node = anchor.current as unknown as HTMLElement | null;
        if (!node?.addEventListener) return;
        const onContext = (e: Event) => { e.preventDefault(); setMenuOpen(true); };
        node.addEventListener('contextmenu', onContext);
        return () => node.removeEventListener('contextmenu', onContext);
    }, []);

    const onPress = React.useCallback((event?: unknown) => {
        if (isMeta(event)) addAgentToActiveSpace(agent); else focusSession(agent.sessionId);
    }, [agent]);

    const items = React.useMemo<FleetMenuItem[]>(() => {
        const store = usePanesStore.getState();
        const tab = store.tabs.find((x) => x.id === agent.tabId);
        const leafCount = tab ? collectLeaves(tab.root).length : 0;
        const inActive = agent.tabId === store.activeTabId;
        const unread = storage.getState().unreadSessionIds.has(agent.sessionId);
        const inTab = (run: () => void) => () => {
            if (!inActive) usePanesStore.getState().switchTab(agent.tabId);
            run();
        };
        const list: FleetMenuItem[] = [
            unread
                ? { key: 'read', label: t('fleetRail.menuMarkRead'), icon: 'check', onPress: () => storage.getState().markSessionRead(agent.sessionId) }
                : { key: 'unread', label: t('fleetRail.menuMarkUnread'), icon: 'inbox', onPress: () => storage.getState().markSessionUnread(agent.sessionId) },
        ];
        if (!inActive) list.push({ key: 'add', label: t('fleetRail.menuAddToSpace'), icon: 'split', onPress: () => addAgentToActiveSpace(agent) });
        list.push({ key: 'park', label: t('fleetRail.menuPark'), icon: 'archive', onPress: () => { void backgroundPaneSession(agent.sessionId); } });
        if (leafCount > 1) {
            list.push({ key: 'hide', label: t('fleetRail.menuHide'), icon: 'close', onPress: inTab(() => usePanesStore.getState().hideLeaf(agent.leafId)) });
            list.push({ key: 'close', label: t('fleetRail.menuClose'), icon: 'stop', tone: 'danger', onPress: inTab(() => closePaneWithConfirm(agent.leafId)) });
        }
        return list;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [agent, menuOpen]);

    const age = formatAgo(agent.lastActivity, now);
    const subtitle = pending ? t('fleetRail.syncing') : age ? `${statusLabel(agent.state)} · ${age}` : statusLabel(agent.state);

    return (
        <Animated.View layout={fleetLayout} entering={fleetEnter} exiting={fleetExit}>
            <View ref={anchor} collapsable={false} accessibilityLabel={agent.name}>
                <OrbitRow
                    leading={<GlyphSlot state={agent.state} pending={pending} />}
                    title={agent.name}
                    subtitle={subtitle}
                    selected={selected}
                    height={44}
                    onPress={onPress}
                    onLongPress={() => setMenuOpen(true)}
                />
                <Animated.View
                    pointerEvents="none"
                    style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: theme.orbit.radius.control, backgroundColor: theme.orbit.colors.coreMuted }, flashStyle]}
                />
            </View>
            <FleetMenu anchor={anchor} visible={menuOpen} onClose={() => setMenuOpen(false)} items={items} />
        </Animated.View>
    );
});

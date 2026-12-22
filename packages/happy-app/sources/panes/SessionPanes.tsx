import * as React from 'react';
import { PanResponder, Platform, Pressable, View, type LayoutChangeEvent } from 'react-native';
import Reanimated, { Easing as REasing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { useDeviceType } from '@/utils/responsive';
import { usePaneDragStore } from './paneDragStore';
import { PaneFocusHost } from './PaneFocusHost';
import { SessionView } from '@/-session/SessionView';
import { BrowserPaneView } from '@/browser/BrowserPaneView';
import { DocPaneView } from '@/docs/DocPaneView';
import { Glass, Hairline, OrbitButton, OrbitIcon, OrbitText, StatusGlyph } from '@/orbit';
import { AGENT_HEADER_HEIGHT } from '@/stage/AgentHeader';
import { pathBasename } from '@/fleet/fleetModel';
import { PaneRow } from '@/stage/PaneRow';
import { Stage } from '@/stage/Stage';
import { t } from '@/text';
import { storage, useIsDataReady } from '@/sync/storage';
import { collectLeaves, isBrowserLeaf, isDocLeaf, isLeaf, type PaneLeaf, type PaneNode, type PanePending, type PaneSplit } from './paneTree';
import { hasRunOnce, markRunOnce } from './panePersistence';
import { persistCurrentLayout, usePanesStore } from './panesStore';
import { startLayoutSync } from './layoutSync';
import { usePaneAttention } from './usePaneAttention';
import { PaneAlertOverlay } from './PaneAlertOverlay';
import { startBrowserSync } from '@/browser/browserSync';
import { startDocSync } from '@/docs/docSync';
import { dismissPendingPane, retryPendingSpawn } from './splitWithNewSession';
import { useRouteMirror } from './useRouteMirror';
import { paneStyles as styles } from './paneStyles';
import { sync } from '@/sync/sync';

const DIVIDER_HIT_SIZE = 10;

const PHONE_FEEDBACK_PILL_INSET = 208;

const PaneDivider = React.memo(({
    split,
    index,
    extent,
}: {
    split: PaneSplit;
    index: number;
    extent: number;
}) => {
    const { theme } = useUnistyles();
    const isRow = split.direction === 'row';
    const [dragging, setDragging] = React.useState(false);
    const [hovered, setHovered] = React.useState(false);
    const baseRef = React.useRef<number[] | null>(null);

    const handleRef = React.useRef<View | null>(null);

    React.useEffect(() => {
        if (Platform.OS !== 'web') return;
        const el = handleRef.current as unknown as HTMLElement | null;
        if (!el?.addEventListener) return;

        let origin = 0;

        const onDown = (e: PointerEvent) => {
            baseRef.current = usePanesStore.getState().beginResize(split.id);
            origin = isRow ? e.clientX : e.clientY;
            try { el.setPointerCapture(e.pointerId); } catch {  }
            setDragging(true);
            e.preventDefault();
            e.stopPropagation();
        };

        const onMove = (e: PointerEvent) => {
            const base = baseRef.current;
            if (!base || extent <= 0) return;
            const travelled = (isRow ? e.clientX : e.clientY) - origin;
            usePanesStore.getState().resize(split.id, index, travelled / extent, base);
        };

        const onUp = (e: PointerEvent) => {
            if (!baseRef.current) return;
            baseRef.current = null;
            setDragging(false);
            try { el.releasePointerCapture(e.pointerId); } catch {  }
            persistCurrentLayout();
        };

        const onEnter = () => setHovered(true);
        const onLeave = () => setHovered(false);
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp);
        el.addEventListener('pointercancel', onUp);
        el.addEventListener('pointerenter', onEnter);
        el.addEventListener('pointerleave', onLeave);
        return () => {
            el.removeEventListener('pointerdown', onDown);
            el.removeEventListener('pointermove', onMove);
            el.removeEventListener('pointerup', onUp);
            el.removeEventListener('pointercancel', onUp);
            el.removeEventListener('pointerenter', onEnter);
            el.removeEventListener('pointerleave', onLeave);
        };
    }, [split.id, index, isRow, extent]);

    const responder = React.useMemo(() => PanResponder.create({
        onStartShouldSetPanResponder: () => Platform.OS !== 'web',
        onMoveShouldSetPanResponder: () => Platform.OS !== 'web',
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
            baseRef.current = usePanesStore.getState().beginResize(split.id);
            setDragging(true);
        },
        onPanResponderMove: (_evt, gesture) => {
            const base = baseRef.current;
            if (!base || extent <= 0) return;
            const travelled = isRow ? gesture.dx : gesture.dy;
            usePanesStore.getState().resize(split.id, index, travelled / extent, base);
        },
        onPanResponderRelease: () => {
            baseRef.current = null;
            setDragging(false);
            persistCurrentLayout();
        },
        onPanResponderTerminate: () => {
            baseRef.current = null;
            setDragging(false);
            persistCurrentLayout();
        },
    }), [split.id, index, isRow, extent]);

    const grab = DIVIDER_HIT_SIZE;
    return (
        <View
            style={[
                styles.dividerHit,
                isRow ? { width: 1, height: '100%' } : { height: 1, width: '100%' },
            ]}
        >
            <View
                style={[
                    dragging || hovered ? styles.dividerLineActive : styles.dividerLine,
                    isRow ? { width: 1, height: '100%' } : { height: 1, width: '100%' },
                    Platform.OS === 'web' ? {
                        transitionProperty: 'background-color',
                        transitionDuration: `${theme.orbit.motion.duration.tap}ms`,
                        transitionTimingFunction: theme.orbit.motion.easing.tap,
                    } as any : null,
                ]}
            />
            <View
                ref={handleRef}
                {...responder.panHandlers}
                style={[
                    {
                        position: 'absolute',
                        zIndex: 1500,
                    },
                    isRow
                        ? { top: 0, bottom: 0, left: -(grab - 1) / 2, width: grab }
                        : { left: 0, right: 0, top: -(grab - 1) / 2, height: grab },
                    { cursor: isRow ? 'col-resize' : 'row-resize' } as any,
                ]}
            />
        </View>
    );
});

const PanePlaceholder = React.memo(({ leafId, pending }: { leafId: string; pending: PanePending }) => {
    const { theme } = useUnistyles();
    if (pending.state === 'error') {
        return (
            <View style={styles.placeholder} accessibilityLabel={t('paneChrome.spawnFailedLabel')}>
                <Glass radius="float" style={styles.placeholderCard}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.orbit.space[2] }}>
                        <OrbitIcon name="warning" tone="danger" />
                        <OrbitText variant="body" weight="semibold">{t('paneChrome.spawnFailedTitle')}</OrbitText>
                    </View>
                    {!!pending.message && <OrbitText variant="label" tone="soft" numberOfLines={3}>{pending.message}</OrbitText>}
                    <View style={styles.placeholderActions}>
                        <OrbitButton variant="quiet" label={t('alertOverlay.dismiss')} onPress={() => dismissPendingPane(leafId)} accessibilityLabel={t('paneChrome.dismissPane')} />
                        <OrbitButton variant="primary" label={t('common.retry')} onPress={() => retryPendingSpawn(leafId)} accessibilityLabel={t('paneChrome.retrySpawn')} />
                    </View>
                </Glass>
            </View>
        );
    }

    if (pending.launch) {
        const s = theme.orbit.space;
        const name = pathBasename(pending.directory) || pending.directory;
        const prompt = pending.launch.prompt?.trim();
        return (
            <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.orbit.colors.space }} accessibilityLabel={t('paneChrome.connectingLabel')}>
                <View style={{ minHeight: AGENT_HEADER_HEIGHT, justifyContent: 'center', paddingVertical: s[1] + s[1] / 2, paddingHorizontal: s[4] }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[2] }}>
                        <StatusGlyph state="working" size={theme.orbit.size.glyph} />
                        <OrbitText variant="head" weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{name}</OrbitText>
                    </View>
                    <View style={{ paddingLeft: theme.orbit.size.glyph + s[2] }}>
                        <OrbitText variant="label" tone="soft" numberOfLines={1}>{`${t('stage.status.working')} · ${t('stage.pane.starting')}`}</OrbitText>
                    </View>
                </View>
                <Hairline />
                <View style={{ flex: 1, minHeight: 0, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: s[3] }}>
                    <View style={{ width: '100%', maxWidth: theme.orbit.size.stageMaxWidth, paddingBottom: s[3], alignItems: 'flex-end' }}>
                        {prompt ? (
                            <View style={{ maxWidth: '80%', backgroundColor: theme.orbit.colors.raised, borderRadius: theme.orbit.radius.card, paddingHorizontal: s[3], paddingVertical: s[2] }}>
                                <OrbitText variant="body" selectable>{prompt}</OrbitText>
                            </View>
                        ) : null}
                    </View>
                </View>
                <View style={{ alignItems: 'center', paddingHorizontal: s[3], paddingBottom: s[4] }}>
                    <View style={{ width: '100%', maxWidth: theme.orbit.size.stageMaxWidth, gap: s[2] }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[2], paddingHorizontal: s[2], minHeight: 20 }}>
                            <StatusGlyph state="working" size={8} />
                            <OrbitText variant="label" tone="core" numberOfLines={1}>{`${t('stage.status.working')} · ${t('stage.pane.starting')}`}</OrbitText>
                        </View>
                        <Glass radius="float" style={{ minHeight: 56 }} />
                    </View>
                </View>
            </View>
        );
    }

    return (
        <View style={styles.placeholder} accessibilityLabel={t('paneChrome.connectingLabel')}>
            <StatusGlyph state="working" size={theme.orbit.size.glyph} />
            <OrbitText variant="label" tone="soft">{t('stage.pane.starting')}</OrbitText>
        </View>
    );
});

function PaneDropOverlay({ leafId }: { leafId: string }) {
    const { theme } = useUnistyles();
    const target = usePaneDragStore((s) => (s.dragging && s.target?.leafId === leafId ? s.target : null));
    if (!target) return null;
    const zoneStyle =
        target.zone === 'left' ? { left: 0, top: 0, bottom: 0, right: '50%' as any }
            : target.zone === 'right' ? { right: 0, top: 0, bottom: 0, left: '50%' as any }
                : target.zone === 'top' ? { left: 0, right: 0, top: 0, bottom: '50%' as any }
                    : target.zone === 'bottom' ? { left: 0, right: 0, bottom: 0, top: '50%' as any }
                        : { left: 0, right: 0, top: 0, bottom: 0 };
    return (
        <View
            pointerEvents="none"
            accessibilityLabel={`Drop zone ${target.zone}`}
            style={[
                styles.dropOverlay,
                zoneStyle,
                { backgroundColor: theme.orbit.colors.coreMuted, borderColor: theme.orbit.colors.core },
            ]}
        />
    );
}

const PaneLeafView = React.memo(({
    leaf,
    isRowParent,
    showChrome,
    single = false,
}: {
    leaf: PaneLeaf;
    isRowParent: boolean;
    showChrome: boolean;
    single?: boolean;
}) => {
    const { id: leafId, sessionId, pending } = leaf;
    const { theme } = useUnistyles();
    const isChatLeaf = !!sessionId && !pending && !isBrowserLeaf(leaf) && !isDocLeaf(leaf);
    const activeTabId = usePanesStore((s) => s.activeTabId);
    const focused = usePanesStore((s) => s.focusedLeafId === leafId);
    const focusLeaf = usePanesStore((s) => s.focusLeaf);
    const highlighted = usePanesStore((s) => s.highlightedPane?.leafId === leafId);
    const rootRef = React.useRef<View | null>(null);
    React.useEffect(() => {
        if (Platform.OS !== 'web' || !showChrome) return;
        const measure = () => {
            const el = rootRef.current as unknown as HTMLElement | null;
            if (!el?.getBoundingClientRect) return;
            const r = el.getBoundingClientRect();
            usePaneDragStore.getState().registerRect(leafId, { x: r.x, y: r.y, width: r.width, height: r.height });
        };
        measure();
        const unsub = usePaneDragStore.subscribe((s, prev) => {
            if (s.dragging && !prev.dragging) measure();
        });
        return () => {
            unsub();
            usePaneDragStore.getState().unregisterRect(leafId);
        };
    }, [leafId, showChrome]);
    const paneNumber = usePanesStore((s) => {
        const index = collectLeaves(s.root).findIndex((l) => l.id === leafId);
        return index === -1 ? null : index + 1;
    });

    const attention = usePaneAttention(isChatLeaf ? sessionId : null);

    React.useEffect(() => {
        if (!focused) return;
        const viewing = isChatLeaf && sessionId ? sessionId : null;
        storage.getState().setCurrentViewingSession(viewing);
        return () => {
            if (viewing && storage.getState().currentViewingSessionId === viewing) {
                storage.getState().setCurrentViewingSession(null);
            }
        };
    }, [focused, sessionId, isChatLeaf]);

    const hasBrowserToolbar = !pending && isBrowserLeaf(leaf) && !!leaf.machineId && !!activeTabId;
    const paneChrome = React.useMemo(
        () => (showChrome && isChatLeaf ? { leafId, number: paneNumber, focused } : undefined),
        [showChrome, isChatLeaf, leafId, paneNumber, focused],
    );
    const paneRow = showChrome && !isChatLeaf ? (
        <PaneRow
            leafId={leafId}
            number={paneNumber}
            fallbackTitle={isBrowserLeaf(leaf) ? t('stage.inspector.browser') : isDocLeaf(leaf) ? t('stage.inspector.docs') : ''}
        />
    ) : null;

    return (
        <Pressable
            ref={rootRef as any}
            testID="workspace-pane"
            style={[
                single ? styles.leafBare : styles.leaf,
                showChrome && focused && !isChatLeaf && styles.leafFocused,
                Platform.OS === 'web' && showChrome ? {
                    transitionProperty: 'border-color',
                    transitionDuration: `${theme.orbit.motion.duration.tap}ms`,
                    transitionTimingFunction: theme.orbit.motion.easing.tap,
                } as any : null,
            ]}
            onPress={() => focusLeaf(leafId)}
            pointerEvents="box-none"
        >
            {hasBrowserToolbar ? null : paneRow}
            <View style={{ flex: 1, minHeight: 0 }}>
                {pending
                    ? <PanePlaceholder leafId={leafId} pending={pending} />
                    : isBrowserLeaf(leaf) && leaf.machineId && activeTabId
                        ? <BrowserPaneView machineId={leaf.machineId} tabId={activeTabId} paneChrome={paneRow} />
                        : isDocLeaf(leaf)
                            ? <DocPaneView leafId={leafId} sessionId={leaf.sessionId} docId={leaf.docId} />
                            : <PaneFocusHost leafId={leafId}><SessionView id={sessionId} paneChrome={paneChrome} /></PaneFocusHost>}
            </View>

            {showChrome && <PaneDropOverlay leafId={leafId} />}

            {highlighted && (
                <View
                    pointerEvents="none"
                    style={styles.highlightRing}
                    accessibilityLabel="Highlighted pane"
                />
            )}

            {!highlighted && attention !== 'none' && (
                <View
                    pointerEvents="none"
                    style={[
                        styles.attentionRing,
                        { borderColor: attention === 'blocked' ? theme.orbit.colors.needsYou : theme.orbit.colors.ready },
                    ]}
                    accessibilityLabel={attention === 'blocked' ? 'Pane blocked' : 'Pane unread'}
                />
            )}

            {isChatLeaf && sessionId ? (
                <PaneAlertOverlay sessionId={sessionId} />
            ) : null}

        </Pressable>
    );
});

function TabSwitchTransition({ switchKey, children }: { switchKey: string; children: React.ReactNode }) {
    const { theme } = useUnistyles();
    const progress = useSharedValue(1);
    const reducedMotion = useReducedMotion();
    const mountedKeyRef = React.useRef(switchKey);

    const inOut = theme.orbit.motion.bezier.move;
    const duration = theme.orbit.motion.duration.move;

    React.useEffect(() => {
        if (mountedKeyRef.current === switchKey) return;
        mountedKeyRef.current = switchKey;
        if (reducedMotion) { progress.value = 1; return; }
        progress.value = 0;
        progress.value = withTiming(1, {
            duration,
            easing: REasing.bezier(inOut[0], inOut[1], inOut[2], inOut[3]),
        });
    }, [switchKey, reducedMotion, duration, inOut, progress]);

    const animatedStyle = useAnimatedStyle(() => ({
        opacity: progress.value,
        transform: [{ translateX: theme.orbit.space[2] * (1 - progress.value) }],
    }));

    return (
        <Reanimated.View style={[{ flex: 1, minWidth: 0, minHeight: 0 }, animatedStyle]}>
            {children}
        </Reanimated.View>
    );
}

const PaneNodeView = React.memo(({
    node,
    isRowParent,
    showChrome,
}: {
    node: PaneNode;
    isRowParent: boolean;
    showChrome: boolean;
}) => {
    const [extent, setExtent] = React.useState(0);

    const onLayout = React.useCallback((e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout;
        setExtent(!isLeaf(node) && node.direction === 'row' ? width : height);
    }, [node]);

    if (isLeaf(node)) {
        return (
            <PaneLeafView
                leaf={node}
                isRowParent={isRowParent}
                showChrome={showChrome}
            />
        );
    }

    const isRow = node.direction === 'row';

    return (
        <View
            style={[styles.node, { flexDirection: isRow ? 'row' : 'column' }]}
            onLayout={onLayout}
        >
            {node.children.map((child, index) => (
                <React.Fragment key={child.id}>
                    {index > 0 && (
                        <PaneDivider split={node} index={index - 1} extent={extent} />
                    )}
                    <View style={{ flexGrow: node.sizes[index], flexBasis: 0, minWidth: 0, minHeight: 0 }}>
                        <PaneNodeView node={child} isRowParent={isRow} showChrome={showChrome} />
                    </View>
                </React.Fragment>
            ))}
        </View>
    );
});

export const SessionPanes = React.memo((props: { id: string }) => {
    const root = usePanesStore((s) => s.root);
    const syncRouteSession = usePanesStore((s) => s.syncRouteSession);
    const deviceType = useDeviceType();
    const activeTabId = usePanesStore((s) => s.activeTabId);

    const focusedSessionId = usePanesStore((s) => {
        const leaves = collectLeaves(s.root);
        return (leaves.find((l) => l.id === s.focusedLeafId) ?? leaves[0])?.sessionId ?? null;
    });
    React.useEffect(() => {
        if (focusedSessionId) storage.getState().markSessionRead(focusedSessionId);
    }, [focusedSessionId]);

    useRouteMirror();

    React.useEffect(() => { startLayoutSync(); startBrowserSync(); startDocSync(); }, []);
    const pruneSessions = usePanesStore((s) => s.pruneSessions);
    const isDataReady = useIsDataReady();

    React.useEffect(() => {
        if (!isDataReady || hasRunOnce('statusbar-above-v1')) return;
        markRunOnce('statusbar-above-v1');
        if (storage.getState().settings.sessionStatusBarDisplay === 'hidden') {
            sync.applySettings({ sessionStatusBarDisplay: 'above' });
        }
    }, [isDataReady]);

    const deletedSessionIds = storage((s) => s.deletedSessionIds);
    React.useEffect(() => {
        if (deletedSessionIds.size === 0) return;
        pruneSessions((sessionId) => !deletedSessionIds.has(sessionId));
    }, [deletedSessionIds, pruneSessions]);

    React.useEffect(() => {
        if (props.id) syncRouteSession(props.id);
    }, [props.id, syncRouteSession]);

    if (!root) {
        return <SessionView id={props.id} />;
    }

    if (deviceType === 'phone') {
        return (
            <View style={{ flex: 1 }}>
                <SessionView id={props.id} />
            </View>
        );
    }

    return (
        <Stage>
            <TabSwitchTransition switchKey={activeTabId ?? 'none'}>
                <View style={styles.paneArea}>
                    {isLeaf(root)
                        ? <PaneLeafView leaf={root} isRowParent showChrome={false} single />
                        : <PaneNodeView node={root} isRowParent showChrome />}
                </View>
            </TabSwitchTransition>
        </Stage>
    );
});

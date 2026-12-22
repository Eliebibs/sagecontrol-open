import * as React from 'react';
import { createPortal } from 'react-dom';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { enterTiming, exitTiming, useReducedMotion } from '@/orbit/motion';
import { t } from '@/text';
import { PaneFocusContext, usePaneFocusStore, type PaneFocusControls } from './paneFocusStore';

const FOCUS_LAYER = 900;

function isTextField(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    return !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable);
}

export function PaneFocusHost({ leafId, children }: { leafId: string; children: React.ReactNode }) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const reduced = useReducedMotion();
    const open = usePaneFocusStore((s) => s.leafId === leafId);
    const [mounted, setMounted] = React.useState(false);
    const progress = useSharedValue(0);

    const [host] = React.useState(() => {
        const el = document.createElement('div');
        el.style.cssText = 'display:flex;flex-direction:column;flex:1 1 0%;min-width:0;min-height:0';
        return el;
    });
    const slotRef = React.useRef<View>(null);
    const frameRef = React.useRef<View>(null);

    React.useEffect(() => {
        if (open) {
            setMounted(true);
            progress.value = withTiming(1, enterTiming());
        } else if (mounted) {
            progress.value = withTiming(0, exitTiming(), (finished) => {
                if (finished) runOnJS(setMounted)(false);
            });
        }
    }, [open]);

    React.useLayoutEffect(() => {
        const target = (mounted ? frameRef.current : slotRef.current) as unknown as HTMLElement | null;
        if (!target || host.parentNode === target) return;
        target.appendChild(host);
        if (mounted) host.querySelector('textarea')?.focus();
    }, [mounted, host]);

    React.useEffect(() => () => {
        host.remove();
        if (usePaneFocusStore.getState().leafId === leafId) usePaneFocusStore.getState().close();
    }, [host, leafId]);

    React.useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented || isTextField(e.target)) return;
            usePaneFocusStore.getState().close();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    const controls = React.useMemo<PaneFocusControls>(
        () => ({ focused: open, toggle: () => usePaneFocusStore.getState().toggle(leafId) }),
        [open, leafId],
    );

    const scrim = useAnimatedStyle(() => ({ opacity: progress.value }));
    const panel = useAnimatedStyle(() => ({
        opacity: progress.value,
        transform: [{ scale: reduced ? 1 : 0.98 + 0.02 * progress.value }],
    }));
    const blur = `blur(${o.size.focusBlur}px)`;

    return (
        <PaneFocusContext.Provider value={controls}>
            <View ref={slotRef} style={{ flex: 1, minWidth: 0, minHeight: 0 }} />
            {createPortal(children, host)}
            {mounted ? createPortal(
                <View
                    testID="pane-focus-layer"
                    style={{
                        position: 'fixed' as ViewStyle['position'],
                        top: 0, right: 0, bottom: 0, left: 0,
                        zIndex: FOCUS_LAYER,
                        alignItems: 'center',
                        padding: o.space[5],
                    }}
                >
                    <Animated.View
                        style={[
                            StyleSheet.absoluteFill,
                            { backgroundColor: o.colors.focusScrim, backdropFilter: blur, WebkitBackdropFilter: blur } as unknown as ViewStyle,
                            scrim,
                        ]}
                    >
                        <Pressable
                            testID="pane-focus-backdrop"
                            accessibilityLabel={t('stage.header.exitFocus')}
                            onPress={usePaneFocusStore.getState().close}
                            style={[StyleSheet.absoluteFill, { cursor: 'default' } as unknown as ViewStyle]}
                        />
                    </Animated.View>
                    <Animated.View
                        accessibilityRole={'dialog' as never}
                        style={[
                            {
                                flex: 1,
                                width: '100%',
                                maxWidth: o.size.focusMaxWidth,
                                minHeight: 0,
                                borderRadius: o.radius.float,
                                borderWidth: 1,
                                borderColor: o.colors.hairlineStrong,
                                backgroundColor: o.colors.space,
                                overflow: 'hidden',
                            },
                            theme.elevation.high,
                            panel,
                        ]}
                    >
                        <View ref={frameRef} style={{ flex: 1, minWidth: 0, minHeight: 0 }} />
                    </Animated.View>
                </View>,
                document.body,
            ) : null}
        </PaneFocusContext.Provider>
    );
}

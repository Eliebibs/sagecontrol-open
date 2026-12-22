import * as React from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { Glass } from './Glass';
import { enterTiming, useReducedMotion } from './motion';

export type PopoverPlacement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';
type Rect = { x: number; y: number; w: number; h: number };

const SETTLE = 4;

export function OrbitPopover({ anchor, visible, onClose, placement = 'bottom-start', children }: {
    anchor: React.RefObject<View | null>;
    visible: boolean;
    onClose: () => void;
    placement?: PopoverPlacement;
    children?: React.ReactNode;
}) {
    const { theme } = useUnistyles();
    const win = useWindowDimensions();
    const reduced = useReducedMotion();
    const [rect, setRect] = React.useState<Rect | null>(null);
    const progress = useSharedValue(0);

    React.useEffect(() => {
        if (!visible) { setRect(null); progress.value = 0; return; }
        anchor.current?.measureInWindow((x, y, w, h) => {
            setRect({ x, y, w, h });
            progress.value = withTiming(1, enterTiming());
        });
    }, [visible]);

    React.useEffect(() => {
        if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            onClose();
        };
        document.addEventListener('keydown', onKey, true);
        return () => document.removeEventListener('keydown', onKey, true);
    }, [visible, onClose]);

    const anim = useAnimatedStyle(() => ({
        opacity: progress.value,
        transform: [{ translateY: reduced ? 0 : (1 - progress.value) * SETTLE * (placement.startsWith('top') ? -1 : 1) }],
    }));

    if (!visible || !rect) return null;

    const gap = theme.orbit.space[1];
    const edge = theme.orbit.space[2];
    const position: ViewStyle = { position: 'absolute' };
    let maxHeight: number;
    if (placement.startsWith('bottom')) {
        position.top = rect.y + rect.h + gap;
        maxHeight = win.height - (rect.y + rect.h + gap) - edge;
    } else {
        position.bottom = win.height - rect.y + gap;
        maxHeight = rect.y - gap - edge;
    }
    if (placement.endsWith('start')) position.left = Math.max(edge, rect.x);
    else position.right = Math.max(edge, win.width - (rect.x + rect.w));

    return (
        <Modal transparent visible animationType="none" onRequestClose={onClose}>
            <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
            <Animated.View style={[position, anim, { maxHeight, maxWidth: win.width - edge * 2 }]}>
                <Glass radius="float" style={{ minWidth: 160, maxWidth: 360, padding: theme.orbit.space[1], maxHeight, overflow: 'hidden' }}>
                    <ScrollView bounces={false} showsVerticalScrollIndicator={false} style={{ maxHeight: maxHeight - theme.orbit.space[1] * 2 }}>{children}</ScrollView>
                </Glass>
            </Animated.View>
        </Modal>
    );
}

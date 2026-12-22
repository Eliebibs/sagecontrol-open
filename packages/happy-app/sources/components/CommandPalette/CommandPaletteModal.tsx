import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet as RNStyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { Glass } from '@/orbit/Glass';
import { enterTiming, exitTiming, useReducedMotion } from '@/orbit/motion';

interface CommandPaletteModalProps {
    visible: boolean;
    onClose?: () => void;
    children: React.ReactNode;
}

export const COMMAND_BAR_WIDTH = 560;
const TOP_FRACTION = 0.15;
const SETTLE = 6;

export function CommandPaletteModal({ visible, onClose, children }: CommandPaletteModalProps) {
    const { theme } = useUnistyles();
    const { height } = useWindowDimensions();
    const reduced = useReducedMotion();
    const progress = useSharedValue(0);
    const [mounted, setMounted] = React.useState(true);

    useEffect(() => {
        if (visible) {
            setMounted(true);
            progress.value = withTiming(1, enterTiming());
        } else {
            progress.value = withTiming(0, exitTiming(), (finished) => {
                if (finished) runOnJS(setMounted)(false);
            });
        }
    }, [visible]);

    const scrim = useAnimatedStyle(() => ({ opacity: progress.value }));
    const float = useAnimatedStyle(() => ({
        opacity: progress.value,
        transform: [{ translateY: reduced ? 0 : (1 - progress.value) * SETTLE }],
    }));

    if (!mounted) return null;

    return (
        <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
            <Pressable style={RNStyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close">
                <Animated.View style={[RNStyleSheet.absoluteFill, { backgroundColor: theme.orbit.colors.scrim }, scrim]} />
            </Pressable>
            <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', paddingTop: height * TOP_FRACTION }}>
                <Animated.View style={[{ width: '92%', maxWidth: COMMAND_BAR_WIDTH }, float]}>
                    <Glass radius="float">{children}</Glass>
                </Animated.View>
            </View>
        </Modal>
    );
}

import * as React from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { Glass } from './Glass';
import { enterTiming, exitTiming, useReducedMotion } from './motion';
import { OrbitText } from './Text';
import { useKeyboardHeight } from './useKeyboardHeight';

const DISMISS_DISTANCE = 80;
const TRAVEL = 40;

export function OrbitSheet({ visible, onClose, title, children }: {
    visible: boolean;
    onClose: () => void;
    title?: string;
    children?: React.ReactNode;
}) {
    const { theme } = useUnistyles();
    const { width } = useWindowDimensions();
    const reduced = useReducedMotion();
    const centered = Platform.OS === 'web' && width >= 800;
    const [mounted, setMounted] = React.useState(visible);
    const keyboard = useKeyboardHeight();
    const progress = useSharedValue(0);
    const drag = useSharedValue(0);

    React.useEffect(() => {
        if (visible) {
            setMounted(true);
            drag.value = 0;
            progress.value = withTiming(1, enterTiming());
        } else if (mounted) {
            progress.value = withTiming(0, exitTiming(), (finished) => {
                if (finished) runOnJS(setMounted)(false);
            });
        }
    }, [visible]);

    const scrim = useAnimatedStyle(() => ({ opacity: progress.value }));
    const panel = useAnimatedStyle(() => {
        const p = progress.value;
        if (centered) {
            return { opacity: p, transform: [{ scale: reduced ? 1 : 0.98 + 0.02 * p }] };
        }
        return { opacity: p, transform: [{ translateY: (reduced ? 0 : (1 - p) * TRAVEL) + drag.value }] };
    });

    const pan = Gesture.Pan()
        .enabled(!centered)
        .onUpdate((e) => { drag.value = Math.max(0, e.translationY); })
        .onEnd((e) => {
            if (e.translationY > DISMISS_DISTANCE) {
                runOnJS(onClose)();
            } else {
                drag.value = withSpring(0, { damping: 40, stiffness: 400, overshootClamping: true });
            }
        });

    if (!mounted) return null;

    return (
        <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
            <GestureHandlerRootView style={{ flex: 1 }}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close">
                    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.orbit.colors.scrim }, scrim]} />
                </Pressable>
                <View
                    pointerEvents="box-none"
                    style={{
                        flex: 1,
                        justifyContent: centered ? 'center' : 'flex-end',
                        alignItems: centered ? 'center' : 'stretch',
                        paddingBottom: centered ? 0 : keyboard,
                    }}
                >
                    <GestureDetector gesture={pan}>
                        <Animated.View style={[centered ? { width: '100%', maxWidth: 480 } : null, panel]}>
                            <Glass radius="sheet" style={centered ? null : { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}>
                                <View style={{ padding: theme.orbit.space[4], paddingBottom: theme.orbit.space[5], gap: theme.orbit.space[3] }}>
                                    {centered ? null : (
                                        <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: theme.orbit.radius.round, backgroundColor: theme.orbit.colors.hairlineStrong }} />
                                    )}
                                    {title ? <OrbitText variant="head" weight="semibold">{title}</OrbitText> : null}
                                    {children}
                                </View>
                            </Glass>
                        </Animated.View>
                    </GestureDetector>
                </View>
            </GestureHandlerRootView>
        </Modal>
    );
}
